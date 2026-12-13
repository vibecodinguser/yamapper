/**
 * DOM-компоненты выпадающего меню сервисов "Перейти на...".
 */

import { markNmapOwned } from '@/lib/go_to/ownership'
import type { GoToItem } from '@/lib/go_to_settings'
import {
  getGoToSourceDisplayName,
  hasGoToSourceVariants,
  LAYER_MAP_VARIANT,
  LAYER_SATELLITE_VARIANT,
} from '@/lib/go_to_sources'
import { applyGoToTheme } from '@/lib/go_to_theme'
import type { Locale } from '@/lib/i18n/locale.types'
import { parseStaticSvg } from '@/lib/parse_static_svg'

export const MENU_ID = 'nmapUploaderGoToLinksMenu'
export const MENU_ITEMS_ID = 'nmapUploaderGoToLinksItems'
export const GO_TO_MENU_ITEM_ID_PREFIX = 'nmapUploaderGoToLink'

/** Строка меню сервисов. */
export const GO_TO_MENU_ITEM_CLASS = 'yamapper-menu__item'
/** Ручка перетаскивания пункта: за неё строку тянут мышью. */
export const GO_TO_MENU_ITEM_GRIP_CLASS = 'yamapper-menu__grip'

/** Кнопка настроек слоя (стрелка) открывает список слоёв службы. */
export const GO_TO_LAYER_GEAR_CLASS = 'yamapper-goto-gear'
/** Попап со слоями службы. */
export const GO_TO_LAYER_POPUP_ID = 'nmapUploaderGoToLayerPopup'
/** Пункт попапа слоёв; в id подставляется ключ варианта. */
export const GO_TO_LAYER_ITEM_ID_PREFIX = 'nmapUploaderGoToLayerOption'
export const GO_TO_LAYER_ITEM_CLASS = 'yamapper-goto-layer__item'
export const GO_TO_LAYER_PREVIEW_CLASS = 'yamapper-goto-layer__preview'

const GO_TO_MENU_ITEM_ICON_CLASS = 'yamapper-menu__icon'
const GO_TO_MENU_ITEM_LABEL_CLASS = 'yamapper-menu__label'

/** Точки-грип в стиле `grip-vertical`: нарисован, чтобы не тянуть иконку шрифта. */
const GO_TO_MENU_ITEM_GRIP_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="5" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="9" cy="19" r="1.6"/><circle cx="15" cy="5" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="15" cy="19" r="1.6"/></svg>`

export const createGoToMenuElement = (): HTMLElement => {
  const menu = document.createElement('div')
  menu.id = MENU_ID
  menu.className = 'yamapper-popup'

  const content = document.createElement('div')
  content.className = 'yamapper-popup__content'

  const menuItems = document.createElement('div')
  menuItems.id = MENU_ITEMS_ID
  menuItems.className = 'yamapper-menu'
  menuItems.tabIndex = 0
  menuItems.setAttribute('role', 'menu')

  content.appendChild(menuItems)
  menu.appendChild(content)
  applyGoToTheme(menu)
  markNmapOwned(menuItems)
  return markNmapOwned(menu)
}

const createDragGripElement = (): HTMLSpanElement => {
  const grip = document.createElement('span')
  grip.className = GO_TO_MENU_ITEM_GRIP_CLASS
  grip.setAttribute('aria-hidden', 'true')
  grip.appendChild(parseStaticSvg(GO_TO_MENU_ITEM_GRIP_SVG))
  return grip
}

const createIconElement = (iconUrl: string): HTMLSpanElement => {
  const icon = document.createElement('span')
  icon.className = GO_TO_MENU_ITEM_ICON_CLASS
  icon.setAttribute('aria-hidden', 'true')
  icon.style.backgroundImage = `url("${iconUrl}")`
  return icon
}

/**
 * Стрелка «вперёд» — тот же значок, что у нативной ручки настроек слоя в
 * редакторе (`nk-icon_id_forward-small`).
 */
const GO_TO_LAYER_SETTINGS_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><path d="m8 6.2 4.7 4.8L8 15.8l.7.7L14 11 8.7 5.5z"/></svg>`

export const createLayerGearElement = (ariaLabel: string): HTMLButtonElement => {
  const gear = document.createElement('button')
  gear.type = 'button'
  // Классы повторяют нативную ручку настроек слоя: размер, прозрачный фон и
  // иконку задаёт сам редактор. Свои правила в `styles.css` переопределяют
  // только раскладку внутри строки меню.
  gear.className = `nk-button nk-button_theme_islands nk-button_size_m nk-button_view_plain nk-map-layers-control-view__layer-settings-switcher ${GO_TO_LAYER_GEAR_CLASS}`
  gear.setAttribute('aria-label', ariaLabel)
  gear.setAttribute('aria-haspopup', 'menu')
  gear.setAttribute('aria-expanded', 'false')

  const iconHost = document.createElement('span')
  iconHost.className =
    'nk-icon nk-icon_id_forward-small nk-icon_align_auto yamapper-goto-gear__icon'
  iconHost.setAttribute('aria-hidden', 'true')
  iconHost.appendChild(parseStaticSvg(GO_TO_LAYER_SETTINGS_ICON_SVG))
  gear.appendChild(iconHost)
  return markNmapOwned(gear)
}

/** Попап со списком слоёв службы. */
export const createLayerPopupElement = (): HTMLElement => {
  const popup = document.createElement('div')
  popup.id = GO_TO_LAYER_POPUP_ID
  popup.className =
    'nk-popup nk-popup_theme_islands nk-menu nk-menu_theme_islands nk-menu_size_m yamapper-goto-layer'
  popup.setAttribute('role', 'menu')
  popup.tabIndex = -1
  popup.hidden = true

  const content = document.createElement('div')
  content.className = 'nk-popup__content'
  popup.appendChild(content)

  applyGoToTheme(popup)
  return markNmapOwned(popup)
}

/**
 * Иконки слоёв 20×20 в палитре редактора: спутник — синие панели и белый
 * корпус с тарелкой, карта — сложенный лист с жёлтой дорогой. Активный пункт
 * показывается цветным, неактивный — обесцвеченным.
 */
const LAYER_PREVIEW_SVGS: Record<string, string> = {
  [LAYER_SATELLITE_VARIANT]: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><rect x="1.1" y="7.4" width="5" height="5.4" rx=".5" fill="#1a8cff"/><path d="M2.8 7.4v5.4M4.5 7.4v5.4" stroke="#fff" stroke-width=".5" opacity=".85"/><rect x="13.9" y="7.4" width="5" height="5.4" rx=".5" fill="#1a8cff"/><path d="M15.6 7.4v5.4M17.3 7.4v5.4" stroke="#fff" stroke-width=".5" opacity=".85"/><rect x="6.6" y="6.2" width="6.8" height="7.6" rx="1.3" fill="#fff" stroke="#1a8cff" stroke-width="1.5"/><circle cx="10" cy="10" r="1.5" fill="#1a8cff"/><path d="M10 6.2V4.3" stroke="#1a8cff" stroke-width="1.2" stroke-linecap="round"/><ellipse cx="12.4" cy="3.5" rx="2.5" ry="1.5" transform="rotate(-38 12.4 3.5)" fill="#1a8cff"/></svg>`,
  [LAYER_MAP_VARIANT]: `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><path d="M1.4 5 6.7 3.2v13.6L1.4 18.6z" fill="#dcecc0"/><path d="M6.7 3.2 13.3 5v13.6L6.7 16.8z" fill="#f3f1e6"/><path d="M13.3 5 18.6 3.2v13.6L13.3 18.6z" fill="#cfe4f7"/><path d="M1.4 10.8c1.7.8 2.7-.5 4.1-.3 1.6.2 2.3 1.5 3.9 1.6 1.7.1 2.4-1 4.1-1.2 1.6-.2 2.7.6 4 .7" stroke="#f9cc45" stroke-width="1.8" fill="none"/><path d="M1.4 5 6.7 3.2v13.6L1.4 18.6zM6.7 3.2 13.3 5v13.6L6.7 16.8zM13.3 5 18.6 3.2v13.6L13.3 18.6z" stroke="#b9c2ae" stroke-width=".55" fill="none" stroke-linejoin="round"/><circle cx="13.8" cy="13.6" r="1.9" fill="#f43"/><circle cx="13.8" cy="13.6" r=".75" fill="#fff"/></svg>`,
}

export type LayerOption = {
  value: string
  label: string
}

const createLayerPreviewElement = (value: string): HTMLSpanElement => {
  const preview = document.createElement('span')
  preview.className = GO_TO_LAYER_PREVIEW_CLASS
  preview.setAttribute('aria-hidden', 'true')
  const svg = LAYER_PREVIEW_SVGS[value]
  if (svg) preview.appendChild(parseStaticSvg(svg))
  return preview
}

export const createLayerOptionElement = (option: LayerOption, isActive: boolean): HTMLElement => {
  const element = document.createElement('div')
  element.id = `${GO_TO_LAYER_ITEM_ID_PREFIX}${option.value}`
  element.className = GO_TO_LAYER_ITEM_CLASS
  element.setAttribute('role', 'menuitemradio')
  element.setAttribute('aria-checked', String(isActive))

  const label = document.createElement('span')
  label.className = 'yamapper-goto-layer__label'
  label.textContent = option.label

  // Миниатюра — замена галочке: в нативном попапе настроек слоя выбор показан
  // цветной иконкой слоя, а не отдельной отметкой.
  element.append(createLayerPreviewElement(option.value), label)
  return markNmapOwned(element)
}

export const createMenuItemElement = (
  item: GoToItem,
  iconUrl: string,
  locale: Locale,
  gearAriaLabel?: string,
): HTMLDivElement => {
  const menuItem = document.createElement('div')
  menuItem.id = `${GO_TO_MENU_ITEM_ID_PREFIX}${item.name}`
  menuItem.className = GO_TO_MENU_ITEM_CLASS
  menuItem.setAttribute('role', 'menuitem')

  const label = document.createElement('span')
  label.className = GO_TO_MENU_ITEM_LABEL_CLASS
  label.textContent = getGoToSourceDisplayName(item.name, locale)

  menuItem.append(createDragGripElement(), createIconElement(iconUrl), label)

  // Кнопка настроек слоя — только у служб с вариантами слоя.
  if (hasGoToSourceVariants(item.name) && gearAriaLabel) {
    menuItem.classList.add('yamapper-menu__item--with-gear')
    // Для подписи кнопки берём полное имя службы из источников (`Google Maps`,
    // `Here Maps`, `Google Earth`), а не короткое имя строки.
    const displayName = getGoToSourceDisplayName(item.name)
    menuItem.appendChild(createLayerGearElement(gearAriaLabel.replace('{name}', displayName)))
  }

  return markNmapOwned(menuItem)
}

export const getGoToSourceNameFromMenuItemId = (menuItemId: string): string => {
  return menuItemId.replace(GO_TO_MENU_ITEM_ID_PREFIX, '')
}

export const isGoToMenuItemTarget = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLElement && target.id.startsWith(GO_TO_MENU_ITEM_ID_PREFIX)

export const isGoToMenuGripTarget = (target: EventTarget | null): target is HTMLElement =>
  target instanceof Element && target.closest(`.${GO_TO_MENU_ITEM_GRIP_CLASS}`) !== null
