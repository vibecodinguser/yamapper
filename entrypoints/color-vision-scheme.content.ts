import { defineContentScript } from 'wxt/utils/define-content-script'
import { initColorVisionScheme, removeColorVisionSchemeFrom } from '@/lib/color_vision_scheme'
import editorStatusCss from '@/lib/color_vision_scheme_editor.css?inline'
import { ensureInjectedStyle, removeInjectedStyle } from '@/lib/injected_styles'

const EDITOR_STATUS_STYLE_ID = 'nmap-color-vision-editor-statuses'

/**
 * Прокидывает выбранную цветовую схему на страницу редактора: инжектируемые
 * листы читают палитру по атрибуту на `<html>`.
 */
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_idle',

  main(ctx) {
    ensureInjectedStyle(EDITOR_STATUS_STYLE_ID, editorStatusCss)
    const stopObserving = initColorVisionScheme()

    ctx.onInvalidated(() => {
      stopObserving()
      removeColorVisionSchemeFrom(document.documentElement)
      removeInjectedStyle(EDITOR_STATUS_STYLE_ID)
    })
  },
})
