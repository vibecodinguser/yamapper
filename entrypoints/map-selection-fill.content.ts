import { browser } from 'wxt/browser'
import { defineContentScript } from 'wxt/utils/define-content-script'
import { isNmapsOrigin } from '@/lib/extension_origins'
import {
  createDefaultSelectionFillSettings,
  getStoredSelectionFillSettings,
  isSelectionFillRequest,
  normalizeSelectionFillSettings,
  postSelectionFillDispose,
  postSelectionFillMessage,
  SELECTION_FILL_STORAGE_KEY,
} from '@/lib/selection_fill'
/**
 * Отдаёт настройки заливки в MAIN-мир.
 *
 * MAIN-скрипт не видит `browser.storage`, поэтому здесь читаем хранилище и
 * пересылаем настройки через `window.postMessage`. Запрос нужен на случай,
 * когда MAIN-скрипт стартовал раньше загрузки настроек.
 */
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_start',

  main(ctx) {
    let current = createDefaultSelectionFillSettings()
    let loaded = false
    let disposed = false

    const publish = (): void => {
      if (!disposed) postSelectionFillMessage(current)
    }

    const sync = async (): Promise<void> => {
      try {
        current = await getStoredSelectionFillSettings()
        loaded = true
        publish()
      } catch (error: unknown) {
        console.warn('[yamapper] load selection fill settings failed:', error)
      }
    }

    void sync()

    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      area: string,
    ): void => {
      if (area !== 'local' || !(SELECTION_FILL_STORAGE_KEY in changes)) return
      current = normalizeSelectionFillSettings(changes[SELECTION_FILL_STORAGE_KEY]?.newValue)
      loaded = true
      publish()
    }

    browser.storage.onChanged.addListener(handleStorageChange)

    const handleWindowMessage = (event: MessageEvent): void => {
      if (event.source !== window || !isNmapsOrigin(event.origin)) return
      if (!isSelectionFillRequest(event.data)) return
      if (loaded) {
        publish()
      } else {
        void sync()
      }
    }

    window.addEventListener('message', handleWindowMessage)

    ctx.onInvalidated(() => {
      disposed = true
      postSelectionFillDispose()
      browser.storage.onChanged.removeListener(handleStorageChange)
      window.removeEventListener('message', handleWindowMessage)
    })
  },
})
