/**
 * Панель числового сдвига геометрии.
 *
 * Открывается по кнопке «Сдвиг на значение» рядом с ней, а не модальным окном:
 * редактор остаётся виден, и пользователь сразу замечает результат. Поля —
 * смещение по X и Y в метрах; оба должны быть числами, и хотя бы одно — не
 * нулём.
 */

import type { TranslateFn } from '@/lib/i18n'
import { ensureInjectedStyle, removeInjectedStyle } from '@/lib/injected_styles'
import panelCss from './panel.css?inline'

export const SHIFT_PANEL_ID = 'yamapper-clipboard-shift-panel'
export const SHIFT_PANEL_STYLE_ID = 'yamapper-clipboard-shift-panel-style'
export const SHIFT_DX_INPUT_ID = 'yamapper-clipboard-shift-dx'
export const SHIFT_DY_INPUT_ID = 'yamapper-clipboard-shift-dy'

/** Стили панели как строка: нужны инжектору и тесту на снапшот. */
export const CLIPBOARD_PANEL_CSS = panelCss

const PANEL_WIDTH = 260
const PANEL_HEIGHT_ESTIMATE = 190
const VIEWPORT_MARGIN = 8

export type ShiftPanelOptions = {
  getTranslator: () => TranslateFn
  /** `true` — операция применена, панель закрывается; `false` — ошибка. */
  onApply: (shift: { dx: number; dy: number }) => boolean
  onClose?: () => void
}

let keyHandler: ((event: KeyboardEvent) => void) | null = null

export const getShiftPanel = (): HTMLFormElement | null => {
  const element = document.getElementById(SHIFT_PANEL_ID)
  return element instanceof HTMLFormElement ? element : null
}

/** Разбирает значение поля: пустая строка и мусор дают `NaN`. */
export const parseShiftValue = (raw: string): number => {
  const normalized = raw.trim().replace(',', '.')
  if (!normalized) return Number.NaN
  const value = Number(normalized)
  return Number.isFinite(value) ? value : Number.NaN
}

const positionPanel = (panel: HTMLElement, anchor: HTMLElement | null): void => {
  if (!anchor) return
  const rect = anchor.getBoundingClientRect()
  const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - PANEL_WIDTH - VIEWPORT_MARGIN)
  const left = Math.min(Math.max(rect.left, VIEWPORT_MARGIN), maxLeft)
  const maxTop = Math.max(
    VIEWPORT_MARGIN,
    window.innerHeight - PANEL_HEIGHT_ESTIMATE - VIEWPORT_MARGIN,
  )
  const top = Math.min(Math.max(rect.bottom + VIEWPORT_MARGIN, VIEWPORT_MARGIN), maxTop)
  panel.style.left = `${left}px`
  panel.style.top = `${top}px`
}

export const closeShiftPanel = (): void => {
  const panel = getShiftPanel()
  if (panel) panel.remove()
  if (keyHandler) {
    document.removeEventListener('keydown', keyHandler, true)
    keyHandler = null
  }
}

export const removeShiftPanel = (): void => {
  closeShiftPanel()
  removeInjectedStyle(SHIFT_PANEL_STYLE_ID)
}

/** Открывает панель рядом с кнопкой; повторный вызов пересоздаёт её. */
export const openShiftPanel = (
  anchor: HTMLElement | null,
  options: ShiftPanelOptions,
): HTMLFormElement | null => {
  if (typeof document === 'undefined') return null
  closeShiftPanel()
  ensureInjectedStyle(SHIFT_PANEL_STYLE_ID, panelCss)

  const t = options.getTranslator()
  const panel = document.createElement('form')
  panel.id = SHIFT_PANEL_ID
  panel.className = 'yamapper-clipboard-shift-form'
  panel.setAttribute('aria-labelledby', 'yamapper-clipboard-shift-title')
  panel.noValidate = true

  const title = document.createElement('p')
  title.id = 'yamapper-clipboard-shift-title'
  title.className = 'yamapper-clipboard-shift-title'
  title.textContent = t('clipboard.shiftTitle')

  const fields = document.createElement('div')
  fields.className = 'yamapper-clipboard-shift-fields'

  const createField = (
    id: string,
    labelText: string,
  ): { label: HTMLLabelElement; input: HTMLInputElement } => {
    const label = document.createElement('label')
    label.className = 'yamapper-clipboard-shift-field'
    label.htmlFor = id
    const caption = document.createElement('span')
    caption.textContent = labelText
    const input = document.createElement('input')
    input.id = id
    input.type = 'number'
    input.step = 'any'
    input.inputMode = 'decimal'
    input.autocomplete = 'off'
    label.append(caption, input)
    return { label, input }
  }

  const dxField = createField(SHIFT_DX_INPUT_ID, t('clipboard.shiftDx'))
  const dyField = createField(SHIFT_DY_INPUT_ID, t('clipboard.shiftDy'))
  fields.append(dxField.label, dyField.label)

  const error = document.createElement('p')
  error.className = 'yamapper-clipboard-shift-error'
  error.setAttribute('role', 'alert')
  error.hidden = true

  const actions = document.createElement('div')
  actions.className = 'yamapper-clipboard-shift-actions'

  const applyButton = document.createElement('button')
  applyButton.type = 'submit'
  applyButton.className = 'yamapper-clipboard-shift-apply'
  applyButton.textContent = t('clipboard.shiftApply')

  const cancelButton = document.createElement('button')
  cancelButton.type = 'button'
  cancelButton.className = 'yamapper-clipboard-shift-cancel'
  cancelButton.textContent = t('clipboard.shiftCancel')
  cancelButton.addEventListener('click', () => {
    closeShiftPanel()
    options.onClose?.()
  })

  actions.append(applyButton, cancelButton)
  panel.append(title, fields, error, actions)

  panel.addEventListener('submit', (event) => {
    event.preventDefault()
    const dx = parseShiftValue(dxField.input.value)
    const dy = parseShiftValue(dyField.input.value)
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
      error.textContent = t('clipboard.invalidShift')
      error.hidden = false
      dxField.input.focus()
      return
    }
    if (options.onApply({ dx, dy })) {
      closeShiftPanel()
      return
    }
    error.textContent = t('clipboard.operationFailed')
    error.hidden = false
  })

  document.body.appendChild(panel)
  positionPanel(panel, anchor)

  keyHandler = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    closeShiftPanel()
    options.onClose?.()
  }
  document.addEventListener('keydown', keyHandler, true)

  dxField.input.focus()
  return panel
}
