/**
 * Попап выбора слоя службы: общий для всех служб с вариантами подложки.
 *
 * Кнопка настроек слоя живёт в строке службы, а сам список — отдельный
 * `nk-popup`, прижатый к её правому краю. Список вложен в меню геосервисов
 * логически, но не в DOM: вложенный скроллящийся попап режет пункты и
 * конфликтует с перетаскиванием строк.
 */

import {
  createLayerOptionElement,
  GO_TO_LAYER_ITEM_CLASS,
  GO_TO_LAYER_ITEM_ID_PREFIX,
  GO_TO_LAYER_POPUP_ID,
  GO_TO_MENU_ITEM_CLASS,
  type LayerOption,
} from '@/lib/go_to/menu_dom'
import { getOwnedElementById } from '@/lib/go_to/ownership'

const GO_TO_LAYER_POPUP_VISIBLE_CLASS = 'yamapper-goto-layer--visible'

const VIEWPORT_MARGIN = 8
/** Нативный список подслоёв отделён от панели слоёв зазором в 1 px. */
const POPUP_GAP = 1

const getPopup = (): HTMLElement | null => getOwnedElementById(GO_TO_LAYER_POPUP_ID)

/**
 * Кнопка, у которой открыт список. Кнопок теперь несколько (по одной в строках
 * служб с вариантами), поэтому активную запоминаем при открытии.
 */
let activeGear: HTMLElement | null = null

const getPopupContent = (popup: HTMLElement): HTMLElement => {
  const content = popup.querySelector<HTMLElement>(':scope > .nk-popup__content')
  return content ?? popup
}

/**
 * Ставит попап у кнопки настроек слоя: справа от неё с зазором в 1 px, а если
 * не влезает в окно — разворачивает влево. По вертикали попап центрируется по
 * строке, как нативный список слоёв, и прижимается к краям окна.
 */
const positionPopup = (popup: HTMLElement, gear: HTMLElement): void => {
  // По горизонтали попап цепляется к правому краю строки, а не кнопки: кнопка
  // отступает от края меню на padding строки, и список заезжал бы на меню.
  const row = gear.closest<HTMLElement>(`.${GO_TO_MENU_ITEM_CLASS}`) ?? gear
  const rowRect = row.getBoundingClientRect()
  const gearRect = gear.getBoundingClientRect()
  const viewportWidth = document.documentElement.clientWidth
  const viewportHeight = document.documentElement.clientHeight

  // Мерим скрытый список как видимый: у `hidden` нулевой размер, и без этого
  // переворот у края окна принимался бы вслепую.
  popup.hidden = false
  popup.style.left = '0px'
  popup.style.top = '0px'
  const popupRect = popup.getBoundingClientRect()

  const fitsRight = rowRect.right + POPUP_GAP + popupRect.width + VIEWPORT_MARGIN <= viewportWidth
  const left = fitsRight
    ? rowRect.right + POPUP_GAP
    : Math.max(VIEWPORT_MARGIN, rowRect.left - POPUP_GAP - popupRect.width)

  const centeredTop = gearRect.top + (gearRect.height - popupRect.height) / 2
  const maxTop = Math.max(VIEWPORT_MARGIN, viewportHeight - popupRect.height - VIEWPORT_MARGIN)
  const top = Math.min(Math.max(VIEWPORT_MARGIN, centeredTop), maxTop)

  popup.style.left = `${left}px`
  popup.style.top = `${top}px`
}

export type LayerPopupHandlers = {
  onPick: (variant: string) => void
}

let handlers: LayerPopupHandlers | null = null

const handleDocumentPointerDown = (event: PointerEvent): void => {
  const target = event.target
  if (!(target instanceof Node)) return
  const popup = getPopup()
  if (popup?.contains(target) || activeGear?.contains(target)) return
  closeLayerPopup()
}

const handleDocumentKeyDown = (event: KeyboardEvent): void => {
  if (event.key !== 'Escape') return
  // Esc внутри списка возвращает к меню служб, а не закрывает оба попапа:
  // пользователь отменил выбор слоя, но не ушёл из меню.
  event.stopPropagation()
  closeLayerPopup()
}

const onPopupClick = (event: MouseEvent): void => {
  const target = event.target
  if (!(target instanceof Element)) return
  const option = target.closest<HTMLElement>(`.${GO_TO_LAYER_ITEM_CLASS}`)
  if (!option || !option.id.startsWith(GO_TO_LAYER_ITEM_ID_PREFIX)) return
  const variant = option.id.slice(GO_TO_LAYER_ITEM_ID_PREFIX.length)
  const onPick = handlers?.onPick
  closeLayerPopup()
  onPick?.(variant)
}

const bindPopup = (popup: HTMLElement): void => {
  if (popup.dataset.nmapLayerBound === 'true') return
  popup.dataset.nmapLayerBound = 'true'
  popup.addEventListener('click', onPopupClick)
}

/** Перерисовывает список слоёв, отмечая цветной миниатюрой активный пункт. */
export const renderLayerPopup = (options: LayerOption[], activeValue: string): void => {
  const popup = getPopup()
  if (!popup) return
  bindPopup(popup)
  getPopupContent(popup).replaceChildren(
    ...options.map((option) => createLayerOptionElement(option, option.value === activeValue)),
  )
}

/**
 * Открывает список слоёв у кнопки настроек слоя.
 *
 * Класс `nk-popup_visible` — нативный переключатель видимости: без него
 * `.nk-popup` остаётся `visibility: hidden`.
 */
export const showLayerPopup = (gear: HTMLElement, handlersArg: LayerPopupHandlers): void => {
  handlers = handlersArg
  const popup = getPopup()
  if (!popup) return

  // Переключение на кнопку другой службы: у прежней снимаем отметку раскрытия.
  if (activeGear && activeGear !== gear) activeGear.setAttribute('aria-expanded', 'false')
  activeGear = gear
  bindPopup(popup)
  popup.hidden = false
  popup.classList.add(GO_TO_LAYER_POPUP_VISIBLE_CLASS, 'nk-popup_visible')
  gear.setAttribute('aria-expanded', 'true')
  positionPopup(popup, gear)
  popup.focus({ preventScroll: true })

  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  document.addEventListener('keydown', handleDocumentKeyDown, true)
}

export const closeLayerPopup = (): void => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  document.removeEventListener('keydown', handleDocumentKeyDown, true)

  const popup = getPopup()
  if (popup) {
    popup.classList.remove(GO_TO_LAYER_POPUP_VISIBLE_CLASS, 'nk-popup_visible')
    popup.hidden = true
  }
  activeGear?.setAttribute('aria-expanded', 'false')
  activeGear = null
  handlers = null
}

export const isLayerPopupOpen = (): boolean => {
  const popup = getPopup()
  return popup !== null && popup.classList.contains(GO_TO_LAYER_POPUP_VISIBLE_CLASS)
}

/** Клик по кнопке настроек слоя поднимает или закрывает список слоёв. */
export const toggleLayerPopup = (gear: HTMLElement, handlersArg: LayerPopupHandlers): void => {
  // Кнопок в меню несколько. Если список уже открыт у другой службы, клик по
  // новой кнопке переключает список на неё, а не закрывает его молча.
  if (isLayerPopupOpen() && activeGear === gear) {
    closeLayerPopup()
    return
  }
  showLayerPopup(gear, handlersArg)
}
