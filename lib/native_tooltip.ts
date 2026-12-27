/**
 * Подсказка к кнопке в стиле нативных кнопок редактора НЯК.
 *
 * Нативные `nk-button` не выставляют атрибут `title`: компонент подсказки
 * вешает на кнопку слушатели мыши и показывает `nk-popup_view_tooltip` —
 * тёмную плашку под кнопкой. Здесь то же самое для кнопок расширения, чтобы
 * они не отличались от соседей по тулбару.
 */

import { markNmapOwned } from '@/lib/go_to/ownership'

export const NATIVE_TOOLTIP_ID = 'yamapper-native-tooltip'

const TOOLTIP_Z_INDEX = '111001'
const MAIN_OFFSET = 5
const VIEWPORT_MARGIN = 10
const OFFSCREEN = '-9999px'

const texts = new WeakMap<HTMLElement, string>()
const bound = new WeakSet<HTMLElement>()

let activeTooltip: HTMLElement | null = null

/** Скрывает открытую подсказку. */
export const hideNativeTooltip = (): void => {
  activeTooltip?.remove()
  activeTooltip = null
}

const placeTooltip = (tooltip: HTMLElement, anchor: HTMLElement): void => {
  const rect = anchor.getBoundingClientRect()
  const width = tooltip.offsetWidth
  const height = tooltip.offsetHeight
  const below = rect.bottom + MAIN_OFFSET
  const above = rect.top - MAIN_OFFSET - height
  const fitsBelow = below + height <= window.innerHeight - VIEWPORT_MARGIN
  const fitsAbove = above >= VIEWPORT_MARGIN
  const useBelow = fitsBelow || !fitsAbove
  const top = Math.max(VIEWPORT_MARGIN, useBelow ? below : above)
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(rect.left, window.innerWidth - width - VIEWPORT_MARGIN),
  )

  tooltip.classList.toggle('nk-popup_direction_bottom-left', useBelow)
  tooltip.classList.toggle('nk-popup_direction_top-left', !useBelow)
  tooltip.style.left = `${Math.round(left + window.scrollX)}px`
  tooltip.style.top = `${Math.round(top + window.scrollY)}px`
}

const showTooltip = (anchor: HTMLElement, text: string): void => {
  hideNativeTooltip()

  const tooltip = document.createElement('div')
  tooltip.id = NATIVE_TOOLTIP_ID
  tooltip.className =
    'nk-popup nk-popup_visible nk-popup_theme_islands nk-popup_view_tooltip nk-popup_direction_bottom-left'
  tooltip.style.zIndex = TOOLTIP_Z_INDEX
  tooltip.style.left = OFFSCREEN
  tooltip.style.top = OFFSCREEN

  const observer = document.createElement('div')
  observer.className = 'nk-size-observer'
  const content = document.createElement('div')
  content.className = 'nk-popup__content'
  content.textContent = text
  observer.appendChild(content)
  tooltip.appendChild(observer)

  markNmapOwned(tooltip)
  document.body.appendChild(tooltip)
  placeTooltip(tooltip, anchor)
  activeTooltip = tooltip
}

/**
 * Вешает на кнопку нативную подсказку с текстом `text`.
 *
 * Повторный вызов обновляет текст и не добавляет вторые слушатели.
 */
export const attachNativeTooltip = (element: HTMLElement, text: string): void => {
  texts.set(element, text)
  if (bound.has(element)) return
  bound.add(element)

  element.addEventListener('mouseenter', () => {
    const current = texts.get(element)
    if (!current) return
    showTooltip(element, current)
  })
  element.addEventListener('mouseleave', hideNativeTooltip)
  element.addEventListener('mousedown', hideNativeTooltip)
  element.addEventListener('click', hideNativeTooltip)
}

/** Меняет текст подсказки уже привязанной кнопки. */
export const setNativeTooltipText = (element: HTMLElement, text: string): void => {
  texts.set(element, text)
}
