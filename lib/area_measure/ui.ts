import { ensureInjectedStyle, removeInjectedStyle } from '@/lib/injected_styles'
import areaMeasureCss from './area_measure.css?inline'

export const AREA_MEASURE_RESULT_ID = 'yamapper-area-measure-result'
export const AREA_MEASURE_STYLE_ID = 'yamapper-area-measure-style'
export const AREA_MEASURE_CSS = areaMeasureCss

export const ensureAreaMeasureStyles = (): void => {
  if (typeof document === 'undefined') return
  ensureInjectedStyle(AREA_MEASURE_STYLE_ID, areaMeasureCss)
}

const ensureResultElement = (): HTMLElement | null => {
  if (typeof document === 'undefined') return null
  ensureAreaMeasureStyles()
  const existing = document.getElementById(AREA_MEASURE_RESULT_ID)
  if (existing) return existing
  if (!document.body) return null
  const element = document.createElement('div')
  element.id = AREA_MEASURE_RESULT_ID
  element.setAttribute('role', 'status')
  element.setAttribute('aria-live', 'polite')
  element.hidden = true
  document.body.appendChild(element)
  return element
}

export const showAreaMeasureMessage = (text: string): void => {
  const element = ensureResultElement()
  if (!element) return
  element.textContent = text
  element.hidden = false
}

export const hideAreaMeasureMessage = (): void => {
  if (typeof document === 'undefined') return
  const element = document.getElementById(AREA_MEASURE_RESULT_ID)
  if (element) element.hidden = true
}

export const removeAreaMeasureMessage = (): void => {
  if (typeof document === 'undefined') return
  document.getElementById(AREA_MEASURE_RESULT_ID)?.remove()
  removeInjectedStyle(AREA_MEASURE_STYLE_ID)
}
