/**
 * Кнопка сдвига стрелками в нативном тулбаре инструментов карты.
 *
 * Кнопка одевается в нативные классы `nk-on-map-toolbar__item`, поэтому
 * наследует размер, тему и подсветку нажатия. Нативной иконки перемещения в
 * общем наборе `nk-icon_id_*` нет (в репозитории не встречается ни одна), а
 * какая иконка у нативной кнопки — не подтверждено, поэтому рисуем SVG сами.
 *
 * Встаёт сразу после нативной кнопки перемещения, если её удалось опознать по
 * подписи; иначе — в конец тулбара.
 */

import { isNmapOwned, markNmapOwned, removeOwnedElementsById } from '@/lib/go_to/ownership'
import { attachNativeTooltip, hideNativeTooltip } from '@/lib/native_tooltip'
import { parseStaticSvg } from '@/lib/parse_static_svg'

/**
 * Крест из четырёх стрелок. Как и нативные иконки редактора, это залитый путь
 * 22×22: цвет наследуется от `nk-icon` (`fill: currentColor`), а не задаётся
 * обводкой — обводку хост перебивает своим `fill`.
 */
export const NUDGE_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><path d="M11 2 8 6h2v3h2V6h2zM11 20l-3-4h2v-3h2v3h2zM2 11l4-3v2h3v2H6v2zM20 11l-4-3v2h-3v2h3v2z"/></svg>'

export const NUDGE_BUTTON_ID = 'nmap-nudge-button'

const BUTTON_CLASSES = [
  'yamapper-nudge-btn',
  'nk-button',
  'nk-button_theme_air',
  'nk-button_size_xl',
  'nk-on-map-toolbar__item',
]

const ON_MAP_TOOLBAR_SELECTOR = '.nk-on-map-toolbar'

/**
 * Нативная кнопка «Режим перетаскивания»: иконка `drag` из набора редактора
 * (`nk-icon_id_drag`). Это тот же якорь, что `nk-icon_id_split` у разреза.
 */
const NATIVE_MOVE_ICON_SELECTOR = '[class*="nk-icon_id_drag"]'

/**
 * Подпись нативной кнопки — запасной якорь, если иконку переименуют. Основа
 * «перемест-» покрывает «Переместить» и «Перемещение», «перетаск-» —
 * «Режим перетаскивания».
 */
const NATIVE_MOVE_LABEL = /(перемест|перемещ|перетаск|сдвиг|move|drag)/i

export const findOnMapToolbar = (): HTMLElement | null =>
  document.querySelector<HTMLElement>(ON_MAP_TOOLBAR_SELECTOR)

const readButtonLabel = (button: HTMLButtonElement): string => {
  const title = button.getAttribute('title') ?? ''
  const aria = button.getAttribute('aria-label') ?? ''
  return `${title} ${aria} ${button.textContent ?? ''}`
}

/**
 * Нативная кнопка перемещения: сначала по иконке `drag`, затем по подписи.
 * Наши кнопки не считаются нативными: у них тот же набор классов тулбара.
 * Если не нашлось ничего — `null`, и кнопка встанет в конец тулбара.
 */
export const findNativeMoveButton = (toolbar: HTMLElement): HTMLButtonElement | null => {
  const byIcon = toolbar.querySelector(NATIVE_MOVE_ICON_SELECTOR)?.closest('button')
  if (byIcon && byIcon.parentElement === toolbar && !isNmapOwned(byIcon)) return byIcon

  for (const element of toolbar.querySelectorAll<HTMLButtonElement>('button')) {
    if (isNmapOwned(element)) continue
    if (NATIVE_MOVE_LABEL.test(readButtonLabel(element))) return element
  }
  return null
}

export const createNudgeButton = (label: string): HTMLButtonElement => {
  const button = document.createElement('button')
  button.type = 'button'
  button.id = NUDGE_BUTTON_ID
  button.className = BUTTON_CLASSES.join(' ')
  button.setAttribute('aria-label', label)
  button.setAttribute('aria-pressed', 'false')

  const iconHost = document.createElement('span')
  iconHost.className = 'nk-icon nk-icon_align_auto yamapper-nudge-icon'
  iconHost.appendChild(parseStaticSvg(NUDGE_ICON_SVG))
  button.appendChild(iconHost)

  markNmapOwned(button)
  attachNativeTooltip(button, label)
  return button
}

export const getNudgeButton = (): HTMLButtonElement | null => {
  const element = document.getElementById(NUDGE_BUTTON_ID)
  return element instanceof HTMLButtonElement ? element : null
}

export const setNudgeButtonActive = (button: HTMLElement, active: boolean): void => {
  button.classList.toggle('nk-button_checked', active)
  button.setAttribute('aria-pressed', active ? 'true' : 'false')
}

/**
 * Нечего двигать или нечем отменить — кнопка на месте, но неактивна.
 *
 * `disabled` вместо скрытия: тулбар не перестраивается, и кнопка не прыгает
 * по нему, когда части контура догружаются.
 */
export const setNudgeButtonDisabled = (button: HTMLButtonElement, disabled: boolean): void => {
  button.disabled = disabled
  button.setAttribute('aria-disabled', disabled ? 'true' : 'false')
}

/** Убирает кнопку и её возможный дубль. */
export const removeNudgeButton = (): void => {
  hideNativeTooltip()
  removeOwnedElementsById(NUDGE_BUTTON_ID)
}

type EnsureNudgeButtonOptions = {
  label: string
  onClick: (button: HTMLButtonElement) => void
}

/**
 * Ставит кнопку в тулбар, если её ещё нет.
 *
 * Тулбар перерисовывается редактором, поэтому вызывающий код повторяет
 * `ensureNudgeButton` по мутациям DOM. Обработчик вешается один раз на
 * конкретный узел, чтобы повторные вызовы не множили подписки.
 */
export const ensureNudgeButton = ({
  label,
  onClick,
}: EnsureNudgeButtonOptions): HTMLButtonElement | null => {
  const toolbar = findOnMapToolbar()
  if (!toolbar) return null

  const existing = getNudgeButton()
  if (existing && existing.parentElement === toolbar) {
    existing.removeAttribute('title')
    attachNativeTooltip(existing, label)
    return existing
  }

  const button = existing ?? createNudgeButton(label)

  if (button.dataset.nmapNudgeBound !== 'true') {
    button.dataset.nmapNudgeBound = 'true'
    button.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      onClick(button)
    })
  }

  const nativeMove = findNativeMoveButton(toolbar)
  if (nativeMove && nativeMove.parentElement === toolbar) {
    nativeMove.insertAdjacentElement('afterend', button)
  } else {
    toolbar.appendChild(button)
  }

  return button
}
