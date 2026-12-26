import { browser } from 'wxt/browser'
import { defineContentScript } from 'wxt/utils/define-content-script'
import { installCsrfTokenListener } from '@/lib/object_tracker/csrf_token'
import { OPEN_TRACKER_PANEL_ACTION } from '@/lib/object_tracker/protocol'
import { ObjectTrackerController } from '@/lib/object_tracker/tracker_controller'

export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_idle',

  main(ctx) {
    const stopCsrfListener = installCsrfTokenListener()
    const controller = new ObjectTrackerController()

    const handleRuntimeMessage = (message: { action?: string }): void => {
      if (message?.action === OPEN_TRACKER_PANEL_ACTION) {
        controller.openTrackerPanel()
      }
    }
    browser.runtime.onMessage.addListener(handleRuntimeMessage)

    controller.start().catch((error: unknown) => {
      console.warn('[yamapper] object tracker start failed:', error)
    })

    ctx.onInvalidated(() => {
      browser.runtime.onMessage.removeListener(handleRuntimeMessage)
      controller.stop()
      stopCsrfListener()
    })
  },
})
