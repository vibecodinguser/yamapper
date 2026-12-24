import { defineContentScript } from 'wxt/utils/define-content-script'
import { isNmapsOrigin } from '@/lib/extension_origins'
import {
  createSelectionFillController,
  isSelectionFillDispose,
  parseSelectionFillMessage,
  publishSelectionFillSettings,
  requestSelectionFillFromPage,
} from '@/lib/selection_fill'

/**
 * Рисует заливку выделения на карте.
 *
 * Скрипт работает в MAIN world: только там видны активности редактора и
 * настоящий `ymaps.Map`. Настройки приходят из изолированного мира сообщением.
 */
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  world: 'MAIN',
  runAt: 'document_start',

  main() {
    const controller = createSelectionFillController()
    const stop = controller.start()

    function cleanup(): void {
      window.removeEventListener('message', onMessage)
      stop()
      delete window.__NMAP_SELECTION_FILL__
    }

    function onMessage(event: MessageEvent): void {
      if (event.source !== window || !isNmapsOrigin(event.origin)) return
      if (isSelectionFillDispose(event.data)) {
        cleanup()
        return
      }
      const settings = parseSelectionFillMessage(event.data)
      if (!settings) return

      publishSelectionFillSettings(settings)
      controller.setSettings(settings)
    }

    window.addEventListener('message', onMessage)
    requestSelectionFillFromPage()
    window.addEventListener('pagehide', cleanup, { once: true })
  },
})
