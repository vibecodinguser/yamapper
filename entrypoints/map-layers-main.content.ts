import { defineContentScript } from 'wxt/utils/define-content-script'
import { isNmapsOrigin } from '@/lib/extension_origins'
import {
  isLayersDispose,
  parseLayersSnapshot,
  postLayersTileStatus,
  requestLayersFromPage,
} from '@/lib/layers/protocol'
import { LayersMapController } from '@/lib/layers/render/controller'
import { ensureLayersOverlayStyles, removeLayersOverlayStyles } from '@/lib/layers/ui'
import { findActiveMap } from '@/lib/nmaps/map_discovery'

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
    const controller = new LayersMapController(findActiveMap, (layerId, status) => {
      postLayersTileStatus({ layerId, status })
    })

    let cleanupDone = false
    const pollTimer = setInterval(() => {
      controller.syncMap()
    }, MAP_POLL_INTERVAL_MS)

    function onMessage(event: MessageEvent): void {
      if (event.source !== window || !isNmapsOrigin(event.origin)) return
      if (isLayersDispose(event.data)) {
        cleanup()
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
      controller.destroy()
      removeLayersOverlayStyles()
    }

    window.addEventListener('message', onMessage)
    window.addEventListener('pagehide', cleanup, { once: true })
    requestLayersFromPage()
  },
})
