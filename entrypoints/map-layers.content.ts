import { browser } from 'wxt/browser'
import { defineContentScript } from 'wxt/utils/define-content-script'
import { isNmapsOrigin } from '@/lib/extension_origins'
import { LayersContentController } from '@/lib/layers/controller'
import type { LayerGeometry } from '@/lib/layers/model'
import { LAYERS_STATE_STORAGE_KEY } from '@/lib/layers/model'
import { getLayersPopupFrameWindow } from '@/lib/layers/popup'
import {
  FETCH_LAYER_TILE_ACTION,
  GET_LAYER_GEOMETRY_ACTION,
  isLayersRequest,
  isLayersTileStatusRequestMessage,
  parseLayersTileFetch,
  parseLayersTileStatus,
  postLayersDispose,
  postLayersSnapshot,
  postLayersTileData,
} from '@/lib/layers/protocol'
import { getStoredLayersState } from '@/lib/layers/storage'
import { fetchTileAsDataUrl } from '@/lib/layers/tile_fetch'

const isGeometry = (value: unknown): value is LayerGeometry => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return Array.isArray(record.points) && Array.isArray(record.paths)
}

const loadGeometryFromBackground = async (layerId: string): Promise<LayerGeometry | null> => {
  try {
    const response = (await browser.runtime.sendMessage({
      action: GET_LAYER_GEOMETRY_ACTION,
      layerId,
    })) as { ok?: unknown; geometry?: unknown } | null | undefined
    if (response?.ok === true && isGeometry(response.geometry)) {
      return response.geometry
    }
    return null
  } catch {
    return null
  }
}

/**
 * Связывает попап слоёв, хранилище и MAIN-мир карты.
 *
 * Изолированный мир читает метаданные из `storage.local`, геометрию — через
 * background и отправляет единый снимок в MAIN-мир. Обратно приходят статусы
 * загрузки тайлов, которые пересылаются открытому попапу.
 */
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_idle',

  main(ctx) {
    const controller = new LayersContentController({
      getState: getStoredLayersState,
      getGeometry: loadGeometryFromBackground,
      postSnapshot: postLayersSnapshot,
      getPopupFrameWindow: getLayersPopupFrameWindow,
    })

    void controller.refresh()

    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      area: string,
    ): void => {
      if (area !== 'local' || !(LAYERS_STATE_STORAGE_KEY in changes)) return
      void controller.refresh()
    }
    browser.storage.onChanged.addListener(handleStorageChange)

    const fetchTile = async (request: { requestId: string; url: string }): Promise<void> => {
      if (!controller.isTileUrlAllowed(request.url)) {
        postLayersTileData({ requestId: request.requestId, ok: false })
        return
      }
      try {
        // Запрос из изолированного мира уходит с Referer страницы редактора:
        // это нужно серверам вроде tile.openstreetmap.org, которые отклоняют
        // запросы без Referer.
        const dataUrl = await fetchTileAsDataUrl(request.url)
        postLayersTileData({
          requestId: request.requestId,
          ok: true,
          dataUrl,
        })
        return
      } catch {
        // Запасной путь через background — для серверов без CORS, когда
        // пользователь выдал доступ к хосту тайлов.
      }
      try {
        const response = (await browser.runtime.sendMessage({
          action: FETCH_LAYER_TILE_ACTION,
          url: request.url,
        })) as { ok?: unknown; dataUrl?: unknown } | null | undefined
        if (response?.ok === true && typeof response.dataUrl === 'string') {
          postLayersTileData({
            requestId: request.requestId,
            ok: true,
            dataUrl: response.dataUrl,
          })
          return
        }
        postLayersTileData({ requestId: request.requestId, ok: false })
      } catch {
        postLayersTileData({ requestId: request.requestId, ok: false })
      }
    }

    const handleWindowMessage = (event: MessageEvent): void => {
      if (isLayersTileStatusRequestMessage(event.data)) {
        controller.handleTileStatusRequest()
        return
      }
      if (event.source !== window || !isNmapsOrigin(event.origin)) return
      if (isLayersRequest(event.data)) {
        void controller.refresh()
        return
      }
      const tileRequest = parseLayersTileFetch(event.data)
      if (tileRequest) {
        void fetchTile(tileRequest)
        return
      }
      const status = parseLayersTileStatus(event.data)
      if (status) {
        controller.handleTileStatus(status)
      }
    }
    window.addEventListener('message', handleWindowMessage)

    ctx.onInvalidated(() => {
      browser.storage.onChanged.removeListener(handleStorageChange)
      window.removeEventListener('message', handleWindowMessage)
      controller.dispose()
      postLayersDispose()
    })
  },
})
