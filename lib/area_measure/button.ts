/**
 * Кнопка измерения площади в нативном управлении картой.
 *
 * Встаёт над нативной кнопкой линейки (`.nk-map-ruler-control-view`): сначала
 * ищем именно её, а без неё кнопку не показываем, чтобы не занимать чужое
 * место в тулбаре. Оформление — нативные классы `nk-button` с темой `air` и
 * размером `xl`.
 */
import { isNmapOwned, markNmapOwned, removeOwnedElementsById } from '@/lib/go_to/ownership'
import { parseStaticSvg } from '@/lib/parse_static_svg'

export const AREA_MEASURE_BUTTON_ID = 'yamapper-area-measure-button'

/**
 * Контур участка с подписью `m²` внутри: так назначение кнопки читается сразу,
 * без наведения. Подпись — `<text>` в системном шрифте без засечек, чтобы
 * оставаться чёткой при размере иконки 22×22.
 */
export const AREA_MEASURE_BUTTON_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><path fill-rule="evenodd" d="M3 5.5 8 2.5l11 2.5.5 11.5L9 20l-6.5-5zM4.8 6.5l-.5 8.2 5 3.5 7.5-2.7-.5-9.3L8.4 4.3z"/><text x="11" y="14.4" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="7" font-weight="500" fill="currentColor">m²</text></svg>'

const BUTTON_CLASSES = [
  'yamapper-area-measure-btn',
  'nk-button',
  'nk-button_theme_air',
  'nk-button_size_xl',
]

const NATIVE_RULER_SELECTOR = '.nk-map-ruler-control-view'

/** Предикат владения сужает тип до HTMLElement; обёртка возвращает boolean. */
const isOwnedElement = (element: Element): boolean => isNmapOwned(element)

/** Нативное управление линейки: перед ним/над ним ставится наша кнопка. */
export const findNativeRulerControl = (): HTMLElement | null => {
  for (const element of document.querySelectorAll<HTMLElement>(NATIVE_RULER_SELECTOR)) {
    if (isOwnedElement(element) || !element.isConnected) continue
    return element
  }
  return null
}

export const createAreaMeasureButton = (label: string): HTMLButtonElement => {
  const button = document.createElement('button')
  button.type = 'button'
  button.id = AREA_MEASURE_BUTTON_ID
  button.className = BUTTON_CLASSES.join(' ')
  button.setAttribute('aria-label', label)
  button.setAttribute('aria-pressed', 'false')
  button.title = label

  const iconHost = document.createElement('span')
  iconHost.className = 'nk-icon nk-icon_align_auto yamapper-area-measure-icon'
  iconHost.appendChild(parseStaticSvg(AREA_MEASURE_BUTTON_ICON_SVG))
  button.appendChild(iconHost)

  return markNmapOwned(button)
}

export const getAreaMeasureButton = (): HTMLButtonElement | null => {
  const element = document.getElementById(AREA_MEASURE_BUTTON_ID)
  return element instanceof HTMLButtonElement ? element : null
}

export const setAreaMeasureButtonActive = (button: HTMLElement, active: boolean): void => {
  button.classList.toggle('nk-button_checked', active)
  button.setAttribute('aria-pressed', active ? 'true' : 'false')
}

export const removeAreaMeasureButton = (): void => {
  removeOwnedElementsById(AREA_MEASURE_BUTTON_ID)
}

type EnsureAreaMeasureButtonOptions = {
  label: string
  onClick: (button: HTMLButtonElement) => void
}

export const ensureAreaMeasureButton = ({
  label,
  onClick,
}: EnsureAreaMeasureButtonOptions): HTMLButtonElement | null => {
  const anchor = findNativeRulerControl()
  if (!anchor) {
    removeAreaMeasureButton()
    return null
  }
  const parent = anchor.parentElement
  if (!parent) return null

  let button = getAreaMeasureButton()
  if (!button) {
    button = createAreaMeasureButton(label)
  } else {
    button.setAttribute('aria-label', label)
    button.title = label
  }

  if (button.dataset.yamapperAreaMeasureBound !== 'true') {
    button.dataset.yamapperAreaMeasureBound = 'true'
    button.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      onClick(button as HTMLButtonElement)
    })
  }

  // Список левых контролов карты — flex column-reverse, поэтому визуально
  // «над линейкой» значит сразу после неё в DOM.
  if (button.parentElement !== parent || button.previousElementSibling !== anchor) {
    parent.insertBefore(button, anchor.nextSibling)
  }
  return button
}
