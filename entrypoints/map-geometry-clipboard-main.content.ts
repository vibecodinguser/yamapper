/**
 * Буфер геометрии в редакторе Народной карты (MAIN world).
 *
 * Скрипт стартует на `document_start`: хук активностей должен встать на
 * прототип редактора до открытия объекта. Буфер живёт в изолированном мире и
 * приходит сообщениями — MAIN-мир не видит `browser.storage`.
 */
import { defineContentScript } from 'wxt/utils/define-content-script'
import { removeEditorMessage, showEditorMessage } from '@/lib/editor_toast'
import { isNmapsOrigin } from '@/lib/extension_origins'
import {
  GeometryClipboardController,
  isGeometryClipboardDisposeMessage,
  parseGeometryClipboardStateMessage,
  requestGeometryClipboardState,
} from '@/lib/geometry_clipboard'
import { createTranslator, readNativeLocale, type TranslateFn } from '@/lib/i18n'

// noinspection JSUnusedGlobalSymbols
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_start',
  world: 'MAIN',

  main() {
    const t: TranslateFn = createTranslator(readNativeLocale())
    const controller = new GeometryClipboardController({
      getTranslator: () => t,
      onMessage: (text) => showEditorMessage(text),
    })
    const stop = controller.start()
    let disposed = false

    const cleanup = (): void => {
      if (disposed) return
      disposed = true
      window.removeEventListener('message', onMessage)
      stop()
      removeEditorMessage()
    }

    function onMessage(event: MessageEvent): void {
      if (event.source !== window || !isNmapsOrigin(event.origin)) return
      if (isGeometryClipboardDisposeMessage(event.data)) {
        cleanup()
        return
      }
      const state = parseGeometryClipboardStateMessage(event.data)
      if (state) controller.setClipboard(state.clipboard)
    }

    window.addEventListener('message', onMessage)
    requestGeometryClipboardState()
    window.addEventListener('pagehide', cleanup, { once: true })
  },
})
