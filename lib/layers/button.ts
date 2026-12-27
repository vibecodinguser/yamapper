import { markNmapOwned } from '@/lib/go_to/ownership'
import { parseStaticSvg } from '@/lib/parse_static_svg'

export const LAYERS_BUTTON_ID = 'nmapLayersButton'

export const LAYERS_BUTTON_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4 3 8.5 12 13l9-4.5L12 4z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="m3 12.5 9 4.5 9-4.5M3 16.5 12 21l9-4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

const LAYERS_BUTTON_CLASS =
  'yamapper-goto-btn yamapper-layers-btn nk-button nk-button_type_link nk-button_theme_air nk-button_size_xl nk-button_view_dark nk-map-region-view__button nk-map-region-view__button_id_goto'

export const createLayersButton = (ariaLabel = ''): HTMLButtonElement => {
  const button = document.createElement('button')
  button.type = 'button'
  button.id = LAYERS_BUTTON_ID
  button.setAttribute('aria-expanded', 'false')
  if (ariaLabel) {
    button.setAttribute('aria-label', ariaLabel)
    button.title = ariaLabel
  }
  button.className = LAYERS_BUTTON_CLASS

  const iconHost = document.createElement('span')
  iconHost.className = 'nk-icon nk-icon_align_auto yamapper-goto-icon'
  iconHost.appendChild(parseStaticSvg(LAYERS_BUTTON_ICON_SVG))
  button.appendChild(iconHost)
  return markNmapOwned(button)
}
