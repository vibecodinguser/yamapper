/**
 * Кнопка измерения площади в редакторе Народной карты (MAIN world).
 *
 * Скрипт стартует на `document_start`: хук активностей должен встать на
 * прототип редактора до открытия объекта. Видимость кнопки приходит из
 * изолированного мира сообщением — MAIN-мир не видит `browser.storage`.
 */
import { defineContentScript } from 'wxt/utils/define-content-script'
import {
  AreaMeasureController,
  isAreaMeasureDisposeMessage,
  parseAreaMeasureEnabledMessage,
  requestAreaMeasureState,
} from '@/lib/area_measure'
import { isNmapsOrigin } from '@/lib/extension_origins'
import { createTranslator, readNativeLocale, type TranslateFn } from '@/lib/i18n'

// noinspection JSUnusedGlobalSymbols
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_start',
  world: 'MAIN',

  main() {
    const t: TranslateFn = createTranslator(readNativeLocale())
    const controller = new AreaMeasureController({
      getTranslator: () => t,
      getLocale: () => readNativeLocale(),
    })
    const stop = controller.start()

    const cleanup = (): void => {
      window.removeEventListener('message', onMessage)
      stop()
    }

    function onMessage(event: MessageEvent): void {
      if (event.source !== window || !isNmapsOrigin(event.origin)) return
      if (isAreaMeasureDisposeMessage(event.data)) {
        cleanup()
        return
      }
      const enabled = parseAreaMeasureEnabledMessage(event.data)
      if (enabled !== null) controller.setEnabled(enabled)
    }

    window.addEventListener('message', onMessage)
    requestAreaMeasureState()
    window.addEventListener('pagehide', cleanup, { once: true })
  },
})
