/**
 * Кнопки буфера геометрии в нативном тулбаре редактора НЯК.
 *
 * Одеваются в нативные классы `nk-on-map-toolbar__item`, как кнопки разреза и
 * сдвига стрелками, поэтому наследуют размер, тему и подсветку. Иконки —
 * залитые SVG 22×22: цвет наследуется от `nk-icon` (`fill: currentColor`).
 */

import { isNmapOwned, markNmapOwned, removeOwnedElementsById } from '@/lib/go_to/ownership'
import { attachNativeTooltip, hideNativeTooltip } from '@/lib/native_tooltip'
import { parseStaticSvg } from '@/lib/parse_static_svg'

export const CLIPBOARD_COPY_BUTTON_ID = 'yamapper-clipboard-copy-button'
export const CLIPBOARD_PASTE_BUTTON_ID = 'yamapper-clipboard-paste-button'
export const CLIPBOARD_DUPLICATE_BUTTON_ID = 'yamapper-clipboard-duplicate-button'
export const CLIPBOARD_SHIFT_BUTTON_ID = 'yamapper-clipboard-shift-button'

export const CLIPBOARD_BUTTON_IDS = [
  CLIPBOARD_COPY_BUTTON_ID,
  CLIPBOARD_PASTE_BUTTON_ID,
  CLIPBOARD_DUPLICATE_BUTTON_ID,
  CLIPBOARD_SHIFT_BUTTON_ID,
] as const

export const COPY_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><path d="M8 3h9a2 2 0 0 1 2 2v9h-2V5H8zM5 7h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zm0 2v9h9v-9z"/></svg>'

export const PASTE_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><path d="M9 2h4a1 1 0 0 1 1 1v1h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2V3a1 1 0 0 1 1-1zM6 7v13h10V7H6zm2 3h6v2H8zm0 4h6v2H8z"/></svg>'

export const DUPLICATE_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><path d="M3 3h10v10H3zM8 8h11v11H8zm2 2v7h7v-7z"/></svg>'

export const SHIFT_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><path d="M11 2 8 6h2v3h2V6h2zM11 20l-3-4h2v-3h2v3h2zM2 11l4-3v2h3v2H6v2zM20 11l-4-3v2h-3v2h3v2z"/></svg>'

const BUTTON_CLASSES = [
  'yamapper-clipboard-btn',
  'nk-button',
  'nk-button_theme_air',
  'nk-button_size_xl',
  'nk-on-map-toolbar__item',
]

const ON_MAP_TOOLBAR_SELECTOR = '.nk-on-map-toolbar'

export const findOnMapToolbar = (): HTMLElement | null =>
  document.querySelector<HTMLElement>(ON_MAP_TOOLBAR_SELECTOR)

export const getClipboardButton = (id: string): HTMLButtonElement | null => {
  const element = document.getElementById(id)
  return element instanceof HTMLButtonElement ? element : null
}

const createClipboardButton = (id: string, label: string, iconSvg: string): HTMLButtonElement => {
  const button = document.createElement('button')
  button.type = 'button'
  button.id = id
  button.className = BUTTON_CLASSES.join(' ')
  button.setAttribute('aria-label', label)

  const iconHost = document.createElement('span')
  iconHost.className = 'nk-icon nk-icon_align_auto yamapper-clipboard-icon'
  iconHost.appendChild(parseStaticSvg(iconSvg))
  button.appendChild(iconHost)

  markNmapOwned(button)
  attachNativeTooltip(button, label)
  return button
}

export const setClipboardButtonDisabled = (button: HTMLButtonElement, disabled: boolean): void => {
  button.disabled = disabled
  button.setAttribute('aria-disabled', disabled ? 'true' : 'false')
}

export type ClipboardButtonConfig = {
  id: string
  label: string
  iconSvg: string
  onClick: (button: HTMLButtonElement) => void
}

/**
 * Ставит кнопки в тулбар, если их ещё нет, и возвращает их по id.
 *
 * Тулбар перерисовывается редактором, поэтому вызывающий код повторяет
 * `ensureClipboardButtons` по мутациям DOM. Обработчик вешается один раз на
 * конкретный узел, чтобы повторные вызовы не множили подписки.
 */
export const ensureClipboardButtons = (
  configs: readonly ClipboardButtonConfig[],
): Map<string, HTMLButtonElement> => {
  const result = new Map<string, HTMLButtonElement>()
  const toolbar = findOnMapToolbar()
  if (!toolbar) return result

  for (const config of configs) {
    const existing = getClipboardButton(config.id)
    if (existing && existing.parentElement === toolbar && isNmapOwned(existing)) {
      existing.removeAttribute('title')
      attachNativeTooltip(existing, config.label)
      result.set(config.id, existing)
      continue
    }

    const button = existing ?? createClipboardButton(config.id, config.label, config.iconSvg)
    if (button.dataset.nmapClipboardBound !== 'true') {
      button.dataset.nmapClipboardBound = 'true'
      button.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        config.onClick(button)
      })
    }
    if (button.parentElement !== toolbar) toolbar.appendChild(button)
    result.set(config.id, button)
  }

  return result
}

export const removeClipboardButton = (id: string): void => {
  hideNativeTooltip()
  removeOwnedElementsById(id)
}

export const removeAllClipboardButtons = (): void => {
  for (const id of CLIPBOARD_BUTTON_IDS) removeClipboardButton(id)
}
