/**
 * Передаёт MAIN-миру настройку показа кнопки измерения площади.
 *
 * MAIN-скрипт не видит `browser.storage`, поэтому читаем его здесь и шлём
 * сообщение; запрос нужен, если MAIN-скрипт стартовал раньше загрузки.
 */
import { browser } from 'wxt/browser'
import { defineContentScript } from 'wxt/utils/define-content-script'
import {
  AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY,
  getStoredAreaMeasureButtonEnabled,
  isAreaMeasureRequestMessage,
  postAreaMeasureDispose,
  postAreaMeasureEnabled,
} from '@/lib/area_measure'
import { isNmapsOrigin } from '@/lib/extension_origins'

export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_start',

  main(ctx) {
    let disposed = false
    let loaded = false
    let current = true

    const publish = (): void => {
      if (!disposed) postAreaMeasureEnabled(current)
    }

    const sync = async (): Promise<void> => {
      try {
        current = await getStoredAreaMeasureButtonEnabled()
        loaded = true
        publish()
      } catch (error: unknown) {
        console.warn('[yamapper] load area measure setting failed:', error)
      }
    }

    void sync()

    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      area: string,
    ): void => {
      if (area !== 'local' || !(AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY in changes)) return
      const nextValue = changes[AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY]?.newValue
      current = nextValue === undefined ? true : Boolean(nextValue)
      loaded = true
      publish()
    }

    browser.storage.onChanged.addListener(handleStorageChange)

    const handleWindowMessage = (event: MessageEvent): void => {
      if (event.source !== window || !isNmapsOrigin(event.origin)) return
      if (!isAreaMeasureRequestMessage(event.data)) return
      if (loaded) publish()
      else void sync()
    }

    window.addEventListener('message', handleWindowMessage)

    ctx.onInvalidated(() => {
      disposed = true
      postAreaMeasureDispose()
      browser.storage.onChanged.removeListener(handleStorageChange)
      window.removeEventListener('message', handleWindowMessage)
    })
  },
})
