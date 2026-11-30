import { browser } from 'wxt/browser'
import { defineContentScript } from 'wxt/utils/define-content-script'
import { createMapBridge } from '@/lib/map_bridge'

/**
 * Мост между background и картой: центрирование, дата трекера, выбор точки.
 *
 * Отдельно от попапа настроек, потому что эти сообщения нужны и при закрытых
 * настройках: дату трекера ставит поле в панели, точку выбирает рисование
 * заметок, а карту центрирует список заметок.
 */
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_idle',

  main(ctx) {
    const bridge = createMapBridge()

    browser.runtime.onMessage.addListener(bridge.handleRuntimeMessage)

    ctx.onInvalidated(() => {
      browser.runtime.onMessage.removeListener(bridge.handleRuntimeMessage)
      bridge.dispose()
    })
  },
})
