import { defineContentScript } from 'wxt/utils/define-content-script'
import { isNmapsOrigin } from '@/lib/extension_origins'
import {
  isLayersDispose,
  parseLayersSnapshot,
  parseLayersTileData,
  postLayersTileFetch,
  postLayersTileStatus,
  requestLayersFromPage,
} from '@/lib/layers/protocol'
import { LayersMapController } from '@/lib/layers/render/controller'
import { TileDataBridge } from '@/lib/layers/render/tile_data_bridge'
import { ensureLayersOverlayStyles, removeLayersOverlayStyles } from '@/lib/layers/ui'
import {
  findActiveMap,
  getSharedActiveMap,
  hookYmapsModuleMap,
  setSharedActiveMap,
  type YmapsMapLike,
} from '@/lib/nmaps/map_discovery'

const MAP_POLL_INTERVAL_MS = 500

/**
 * Рисует временные референсные слои на карте Народной карты.
 *
 * Скрипт работает в MAIN world: только там видны `ymaps.Map` и геообъекты.
 * Снимок слоёв приходит из изолированного мира сообщением, а состояние
 * загрузки тайлов возвращается туда же.
 */
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  world: 'MAIN',
  runAt: 'document_start',

  main() {
    ensureLayersOverlayStyles()
    const getActiveMap = (): YmapsMapLike | null => getSharedActiveMap() ?? findActiveMap()
    const tileBridge = new TileDataBridge((requestId, url) => {
      postLayersTileFetch({ requestId, url })
    })
    const controller = new LayersMapController(getActiveMap, tileBridge.load, (layerId, status) => {
      postLayersTileStatus({ layerId, status })
    })

    let cleanupDone = false
    let ymapsHooked = false
    const syncMap = (): void => {
      const found = findActiveMap()
      if (found && !getSharedActiveMap()) {
        setSharedActiveMap(found)
      }
      if (!ymapsHooked) {
        const candidate = (globalThis as unknown as Record<string, unknown>).ymaps
        ymapsHooked = hookYmapsModuleMap(candidate, (map) => {
          setSharedActiveMap(map)
        })
      }
      controller.syncMap()
    }
    syncMap()
    const pollTimer = setInterval(syncMap, MAP_POLL_INTERVAL_MS)

    function onMessage(event: MessageEvent): void {
      if (event.source !== window || !isNmapsOrigin(event.origin)) return
      if (isLayersDispose(event.data)) {
        cleanup()
        return
      }
      const tileData = parseLayersTileData(event.data)
      if (tileData) {
        tileBridge.handleResponse(tileData)
        return
      }
      const snapshot = parseLayersSnapshot(event.data)
      if (!snapshot) return
      controller.render(snapshot)
    }

    function cleanup(): void {
      if (cleanupDone) return
      cleanupDone = true
      clearInterval(pollTimer)
      window.removeEventListener('message', onMessage)
      tileBridge.destroy()
      controller.destroy()
      removeLayersOverlayStyles()
    }

    window.addEventListener('message', onMessage)
    window.addEventListener('pagehide', cleanup, { once: true })
    requestLayersFromPage()
  },
})
