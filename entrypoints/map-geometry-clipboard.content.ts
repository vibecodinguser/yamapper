/**
 * Хранит буфер геометрии в `browser.storage.local` для MAIN-скрипта редактора.
 *
 * MAIN-мир не видит `browser.storage`, поэтому изолированный мир слушает
 * запросы и записи через `window.postMessage` и публикует актуальное состояние.
 */
import { browser } from 'wxt/browser'
import { defineContentScript } from 'wxt/utils/define-content-script'
import { isNmapsOrigin } from '@/lib/extension_origins'
import {
  GEOMETRY_CLIPBOARD_STORAGE_KEY,
  type GeometryClipboard,
  isGeometryClipboardRequestMessage,
  normalizeGeometryClipboard,
  parseGeometryClipboardWriteMessage,
  postGeometryClipboardDispose,
  postGeometryClipboardState,
  readGeometryClipboard,
  writeGeometryClipboard,
} from '@/lib/geometry_clipboard'

export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_start',

  main(ctx) {
    let disposed = false
    let loaded = false
    let current: GeometryClipboard | null = null

    const publish = (): void => {
      if (!disposed) postGeometryClipboardState(current)
    }

    const sync = async (): Promise<void> => {
      try {
        current = await readGeometryClipboard()
        loaded = true
        publish()
      } catch (error: unknown) {
        console.warn('[yamapper] load geometry clipboard failed:', error)
      }
    }

    void sync()

    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      area: string,
    ): void => {
      if (area !== 'local' || !(GEOMETRY_CLIPBOARD_STORAGE_KEY in changes)) return
      current = normalizeGeometryClipboard(changes[GEOMETRY_CLIPBOARD_STORAGE_KEY]?.newValue)
      loaded = true
      publish()
    }

    browser.storage.onChanged.addListener(handleStorageChange)

    const handleWindowMessage = (event: MessageEvent): void => {
      if (event.source !== window || !isNmapsOrigin(event.origin)) return
      if (isGeometryClipboardRequestMessage(event.data)) {
        if (loaded) publish()
        else void sync()
        return
      }
      const clipboard = parseGeometryClipboardWriteMessage(event.data)
      if (!clipboard) return
      current = clipboard
      loaded = true
      void writeGeometryClipboard(clipboard)
        .then(publish)
        .catch((error: unknown) => {
          console.warn('[yamapper] write geometry clipboard failed:', error)
        })
    }

    window.addEventListener('message', handleWindowMessage)

    ctx.onInvalidated(() => {
      disposed = true
      postGeometryClipboardDispose()
      browser.storage.onChanged.removeListener(handleStorageChange)
      window.removeEventListener('message', handleWindowMessage)
    })
  },
})
