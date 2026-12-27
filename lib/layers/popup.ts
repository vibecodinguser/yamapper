import { GO_TO_POPUP_VISIBLE_CLASS } from '@/lib/go_to_styles'
import { createMapIframePopup } from '@/lib/map_iframe_popup'
import { LAYERS_FIT_HEIGHT_MESSAGE, LAYERS_POPUP_ID } from './protocol'

const popup = createMapIframePopup({
  popupId: LAYERS_POPUP_ID,
  pagePath: '/layers.html',
  popupClassName: `yamapper-popup ${GO_TO_POPUP_VISIBLE_CLASS} yamapper-layers-popup`,
  contentClassName: 'yamapper-layers-popup__content',
  iframeClassName: 'yamapper-layers-popup__iframe',
  fitHeightMessage: LAYERS_FIT_HEIGHT_MESSAGE,
})

export const isLayersPopupOpen = popup.isOpen
export const closeLayersPopup = popup.close
export const toggleLayersPopup = popup.toggle
export const teardownLayersPopup = popup.teardown

/** Окно iframe попапа слоёв, если он открыт. */
export const getLayersPopupFrameWindow = (): Window | null => {
  if (typeof document === 'undefined') return null
  const popupElement = document.getElementById(LAYERS_POPUP_ID)
  if (!popupElement) return null
  const frame = popupElement.querySelector<HTMLIFrameElement>('iframe')
  return frame?.contentWindow ?? null
}
