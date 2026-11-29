/**
 * Короткое сообщение инструмента редактора поверх карты.
 *
 * Плашка общая для инструментов, которые живут в редакторе НЯК: разрез и сдвиг
 * стрелками. Своей плашки у редактора нет, а в тулбаре места для текста не
 * хватает. Узел один на страницу, поэтому сообщения двух инструментов не
 * накладываются друг на друга.
 *
 * Элемент живёт в узле с префиксом `yamapper-`, поэтому не пересекается с
 * разметкой хоста.
 */

import { ensureInjectedStyle, removeInjectedStyle } from '@/lib/injected_styles'
import toastCss from './editor_toast.css?inline'

/** Стили плашки как строка: нужны и инжектору, и тесту на совпадение id. */
export const EDITOR_TOAST_CSS = toastCss

export const EDITOR_TOAST_ID = 'yamapper-editor-toast'
export const EDITOR_TOAST_STYLE_ID = 'yamapper-editor-toast-style'

/** Сколько сообщение висит на экране, мс. */
export const TOAST_VISIBLE_MS = 2500

let hideTimer: ReturnType<typeof setTimeout> | null = null

const ensureToast = (): HTMLElement | null => {
  if (typeof document === 'undefined') return null

  ensureInjectedStyle(EDITOR_TOAST_STYLE_ID, toastCss)

  const existing = document.getElementById(EDITOR_TOAST_ID)
  if (existing) return existing

  const toast = document.createElement('div')
  toast.id = EDITOR_TOAST_ID
  toast.setAttribute('role', 'status')
  toast.setAttribute('aria-live', 'polite')
  toast.hidden = true
  document.body.appendChild(toast)
  return toast
}

/** Показывает сообщение и прячет его через `TOAST_VISIBLE_MS`. */
export const showEditorMessage = (text: string): void => {
  const toast = ensureToast()
  if (!toast) return

  toast.textContent = text
  toast.hidden = false

  if (hideTimer !== null) {
    clearTimeout(hideTimer)
  }
  hideTimer = setTimeout(() => {
    hideTimer = null
    toast.hidden = true
  }, TOAST_VISIBLE_MS)
}

/** Убирает сообщение, таймер и вставленный стиль. */
export const removeEditorMessage = (): void => {
  if (hideTimer !== null) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
  if (typeof document === 'undefined') return
  document.getElementById(EDITOR_TOAST_ID)?.remove()
  removeInjectedStyle(EDITOR_TOAST_STYLE_ID)
}
