import { ensureInjectedStyle, removeInjectedStyle } from '@/lib/injected_styles'
import layersOverlayCss from './ui/styles.css?inline'

export const LAYERS_OVERLAY_STYLE_ID = 'nmap-layers-overlay-style'

export const LAYERS_OVERLAY_CSS = layersOverlayCss

export const ensureLayersOverlayStyles = (): void => {
  if (typeof document === 'undefined') return
  ensureInjectedStyle(LAYERS_OVERLAY_STYLE_ID, layersOverlayCss)
}

export const removeLayersOverlayStyles = (): void => {
  removeInjectedStyle(LAYERS_OVERLAY_STYLE_ID)
}
