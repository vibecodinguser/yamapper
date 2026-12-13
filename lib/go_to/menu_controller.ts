/**
 * Управление всплывающим меню ссылок "Перейти на..." и переход по координатам.
 */

import {
  consumeDragMoved,
  DRAG_ACTIVE_ATTRIBUTE,
  type DragSortRow,
  moveRowToRow,
  resetDragMoved,
  restoreRowOrder,
  startDragSort,
} from '@/lib/go_to/drag_sort'
import {
  closeLayerPopup,
  GO_TO_LAYER_POPUP_VISIBLE_CLASS,
  renderLayerPopup,
  toggleLayerPopup,
} from '@/lib/go_to/layer_popup'
import {
  createMenuItemElement,
  GO_TO_LAYER_GEAR_CLASS,
  GO_TO_LAYER_POPUP_ID,
  GO_TO_MENU_ITEM_ID_PREFIX,
  getGoToSourceNameFromMenuItemId,
  isGoToMenuGripTarget,
  isGoToMenuItemTarget,
  MENU_ID,
  MENU_ITEMS_ID,
} from '@/lib/go_to/menu_dom'
import { getOwnedElementById } from '@/lib/go_to/ownership'
import { getServiceButton } from '@/lib/go_to/toolbar_mount'
import { hideGoToTooltip, showGoToTooltip } from '@/lib/go_to_dom'
import {
  type LayerVariantsState,
  normalizeLayerVariants,
  readLayerVariants,
  setLayerVariant,
} from '@/lib/go_to_layer_variants'
import { buildGoToLink, getMapLocationFromUrl } from '@/lib/go_to_link'
import {
  applyGoToVisibleOrder,
  type GoToItem,
  getActiveGoToItems,
  getStoredGoToItems,
  setStoredGoToItems,
} from '@/lib/go_to_settings'
import {
  GO_TO_SOURCES,
  getGoToSourceIconUrl,
  getGoToSourceVariantKeys,
  hasGoToSourceVariants,
  LAYER_SATELLITE_VARIANT,
} from '@/lib/go_to_sources'
import { GO_TO_MENU_ITEM_HOVERED_CLASS, GO_TO_POPUP_VISIBLE_CLASS } from '@/lib/go_to_styles'
import { syncGoToTheme } from '@/lib/go_to_theme'
import type { Locale } from '@/lib/i18n/locale.types'
import type { MessageKey } from '@/lib/i18n/messages/types'
import type { TranslateFn } from '@/lib/i18n/types'

const getMenu = (): HTMLElement | null => getOwnedElementById(MENU_ID)
const getMenuItems = (): HTMLElement | null => getOwnedElementById(MENU_ITEMS_ID)

/**
 * Выбранные слои служб. Держим в памяти, чтобы клик по пункту меню оставался
 * синхронным: читать хранилище в обработчике клика пришлось бы асинхронно.
 */
let currentLayerVariants: LayerVariantsState = {}

const layerVariantsEqual = (a: LayerVariantsState, b: LayerVariantsState): boolean => {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every((key) => a[key] === b[key])
}

/** Принимает состояние из хранилища. `true` — если выбор изменился. */
export const applyLayerVariants = (value: unknown): boolean => {
  const next = normalizeLayerVariants(value)
  if (layerVariantsEqual(next, currentLayerVariants)) return false
  currentLayerVariants = next
  return true
}

/** Загружает сохранённые слои на старте жизненного цикла. */
export const loadLayerVariants = async (): Promise<LayerVariantsState> => {
  currentLayerVariants = await readLayerVariants()
  return currentLayerVariants
}

/** Активный слой службы: сохранённый или вариант по умолчанию. */
const activeLayerVariantFor = (sourceName: string): string | undefined => {
  const source = GO_TO_SOURCES[sourceName]
  if (!source?.variants) return undefined
  const stored = currentLayerVariants[sourceName]
  if (stored && stored in source.variants) return stored
  // Слой по умолчанию у всех служб — спутник. Явный `defaultVariant` главнее,
  // но если его забыли, всё равно откатываемся к спутнику, а не к первому
  // ключу вариантов: порядок ключей может начаться со схемы.
  if (source.defaultVariant) return source.defaultVariant
  if (LAYER_SATELLITE_VARIANT in source.variants) return LAYER_SATELLITE_VARIANT
  return getGoToSourceVariantKeys(sourceName)[0]
}

/** Слой, применяемый к ссылке: у служб без вариантов его нет. */
const resolvedLayerVariantFor = (sourceName: string): string | undefined =>
  hasGoToSourceVariants(sourceName) ? activeLayerVariantFor(sourceName) : undefined

const getMenuRows = (): DragSortRow[] => {
  const menuItems = getMenuItems()
  if (!menuItems) return []

  const rows: DragSortRow[] = []
  for (const child of Array.from(menuItems.children)) {
    if (!(child instanceof HTMLElement)) continue
    rows.push({ key: getGoToSourceNameFromMenuItemId(child.id), element: child })
  }
  return rows
}

const setMenuRowDragging = (name: string | null): void => {
  for (const row of getMenuRows()) {
    if (row.key === name) {
      row.element.setAttribute(DRAG_ACTIVE_ATTRIBUTE, 'true')
    } else {
      row.element.removeAttribute(DRAG_ACTIVE_ATTRIBUTE)
    }
  }
}

const persistMenuOrder = async (): Promise<void> => {
  const visibleNames = getMenuRows().map((row) => row.key)
  const stored = await getStoredGoToItems()
  const next = applyGoToVisibleOrder(stored, visibleNames)
  if (next === stored) return
  await setStoredGoToItems(next)
}

function onPersistMenuOrderError(error: unknown): void {
  console.warn('[yamapper] go-to menu order save failed:', error)
}

const persistMenuOrderSafely = (): void => {
  persistMenuOrder().catch(onPersistMenuOrderError)
}

const handleMenuItemPointerDown = (event: PointerEvent): void => {
  const target = event.target
  if (!(target instanceof Element)) return

  // Тянем только за ручку: остальная площадь строки — клик для перехода.
  if (!isGoToMenuGripTarget(target)) return

  const menuItem = target.closest(`[id^="${GO_TO_MENU_ITEM_ID_PREFIX}"]`)
  const menuItems = getMenuItems()
  if (!(menuItem instanceof HTMLElement) || !menuItems?.contains(menuItem)) return

  // Клик по пункту после перетаскивания открывать ссылку не должен.
  resetDragMoved()

  const initialKeys = getMenuRows().map((row) => row.key)
  const name = getGoToSourceNameFromMenuItemId(menuItem.id)

  startDragSort({
    event,
    key: name,
    getRows: getMenuRows,
    onMoveStart: setMenuRowDragging,
    onReorder: (movedKey, targetKey) => {
      const container = getMenuItems()
      if (container) moveRowToRow(getMenuRows(), container, movedKey, targetKey)
    },
    onRestore: () => {
      const container = getMenuItems()
      if (container) restoreRowOrder(getMenuRows(), container, initialKeys)
    },
    onMoveEnd: (_movedKey, moved) => {
      setMenuRowDragging(null)
      if (moved) persistMenuOrderSafely()
    },
    onCancel: () => setMenuRowDragging(null),
  })
}

export const openGoToLink = (
  sourceName: string,
  keepFocus: boolean,
  onAfterOpen?: () => void,
): void => {
  const source = GO_TO_SOURCES[sourceName]
  const mapLocation = getMapLocationFromUrl(window.location.href)
  if (source && mapLocation) {
    // Выбранный слой берём и для обычного клика, и для открытия в фоне
    // средней кнопкой: это одна и та же ссылка на карту.
    const link = buildGoToLink(source, mapLocation, new Date(), resolvedLayerVariantFor(sourceName))
    if (link) {
      window.open(link, '_blank')
      if (keepFocus) {
        window.focus()
      } else {
        onAfterOpen?.()
      }
    }
  }
}

export const renderMenuItems = (
  items: GoToItem[],
  locale: Locale,
  onOpenLink: (sourceName: string, keepFocus: boolean) => void,
  getTranslator?: () => TranslateFn,
): void => {
  const menuItems = getMenuItems()
  if (!menuItems) return

  menuItems.replaceChildren()

  // Перетаскивание слушает контейнер, а не отдельные пункты: пункты
  // пересоздаются при каждой перерисовке меню, а контейнер живёт до удаления.
  if (menuItems.dataset.nmapGoToDragBound !== 'true') {
    menuItems.dataset.nmapGoToDragBound = 'true'
    menuItems.addEventListener('pointerdown', handleMenuItemPointerDown)
  }

  const t = getTranslator?.() ?? ((key: string) => key)

  for (const item of getActiveGoToItems(items)) {
    const iconUrl = getGoToSourceIconUrl(item.name)
    const menuItem = createMenuItemElement(
      item,
      iconUrl,
      locale,
      t('goTo.layer.ariaLabel' as MessageKey),
    )

    menuItem.addEventListener('mouseover', (e: MouseEvent) => {
      const target = e.currentTarget
      if (isGoToMenuItemTarget(target)) {
        target.classList.add(GO_TO_MENU_ITEM_HOVERED_CLASS)
      }
    })

    menuItem.addEventListener('mouseout', (e: MouseEvent) => {
      const target = e.currentTarget
      if (isGoToMenuItemTarget(target)) {
        target.classList.remove(GO_TO_MENU_ITEM_HOVERED_CLASS)
      }
    })

    menuItem.addEventListener('click', (e: MouseEvent) => {
      const target = e.currentTarget
      if (!isGoToMenuItemTarget(target)) return
      // Кнопка настроек слоя внутри строки не должна открывать ссылку: всплытие
      // гасим здесь, в строке, чтобы клик по любому будущему элементу
      // управления вёл себя так же.
      if (e.target instanceof Element && e.target.closest(`.${GO_TO_LAYER_GEAR_CLASS}`)) return
      if (consumeDragMoved()) return
      onOpenLink(getGoToSourceNameFromMenuItemId(target.id), false)
    })

    menuItem.addEventListener('auxclick', (e: MouseEvent) => {
      if (e.button === 1) {
        const target = e.currentTarget
        if (isGoToMenuItemTarget(target)) {
          e.preventDefault()
          onOpenLink(getGoToSourceNameFromMenuItemId(target.id), true)
        }
      }
    })

    menuItems.appendChild(menuItem)
  }

  // Клик по кнопке настроек слоя перехватываем на контейнере: пункты
  // пересоздаются, а контейнер живёт до удаления меню.
  if (menuItems.dataset.nmapLayerGearBound !== 'true') {
    menuItems.dataset.nmapLayerGearBound = 'true'
    menuItems.addEventListener('click', (event) => handleLayerGearClick(event, getTranslator))
    menuItems.addEventListener('mouseover', (event) => handleLayerGearTooltipOver(event))
    menuItems.addEventListener('mouseout', (event) => handleLayerGearTooltipOut(event))
  }
}

/**
 * Подсказка у кнопки настроек слоя. Делегирование на контейнер по той же
 * причине, что и у клика: строки пересоздаются, а контейнер живёт до удаления
 * меню.
 */
const handleLayerGearTooltipOver = (event: MouseEvent): void => {
  const gear = getLayerGearFromEvent(event)
  if (!gear) return
  // Переход внутри кнопки (например, к иконке) не должен мигать подсказкой.
  const related = event.relatedTarget
  if (related instanceof Node && gear.contains(related)) return
  showGoToTooltip(gear.getAttribute('aria-label') ?? '', gear, 'top')
}

const handleLayerGearTooltipOut = (event: MouseEvent): void => {
  const gear = getLayerGearFromEvent(event)
  if (!gear) return
  const related = event.relatedTarget
  if (related instanceof Node && gear.contains(related)) return
  hideGoToTooltip()
}

const getLayerGearFromEvent = (event: Event): HTMLElement | null => {
  const target = event.target
  if (!(target instanceof Element)) return null
  return target.closest<HTMLElement>(`.${GO_TO_LAYER_GEAR_CLASS}`)
}

const getSourceNameFromGear = (gear: HTMLElement): string | null => {
  const row = gear.closest<HTMLElement>(`[id^="${GO_TO_MENU_ITEM_ID_PREFIX}"]`)
  return row ? getGoToSourceNameFromMenuItemId(row.id) : null
}

const handleLayerGearClick = (event: MouseEvent, getTranslator?: () => TranslateFn): void => {
  const target = event.target
  if (!(target instanceof Element)) return
  const gear = target.closest<HTMLElement>(`.${GO_TO_LAYER_GEAR_CLASS}`)
  if (!gear) return
  event.stopPropagation()
  event.preventDefault()
  hideGoToTooltip()

  const sourceName = getSourceNameFromGear(gear)
  if (!sourceName) return

  const t = getTranslator?.() ?? ((key: string) => key)
  const options = getGoToSourceVariantKeys(sourceName).map((value) => ({
    value,
    label: t(`goTo.layer.${value}` as MessageKey),
  }))
  renderLayerPopup(options, activeLayerVariantFor(sourceName) ?? '')

  toggleLayerPopup(gear, {
    onPick: (variant: string) => {
      // Повторный выбор того же слоя ничего не пишет в хранилище: лишняя
      // запись будит storage.onChanged во всех вкладках.
      if (variant === activeLayerVariantFor(sourceName)) return
      applyLayerVariants({ ...currentLayerVariants, [sourceName]: variant })
      void setLayerVariant(sourceName, variant)
      renderLayerPopup(options, activeLayerVariantFor(sourceName) ?? '')
    },
  })
}

const positionMenu = (): void => {
  const menu = getMenu()
  const button = getServiceButton()
  if (!menu || !button) return

  const documentRoot = document.documentElement
  const buttonRect = button.getBoundingClientRect()
  menu.style.bottom = `${documentRoot.clientHeight - buttonRect.top + 10}px`
  menu.style.left = `${Math.max(buttonRect.left, 12)}px`
}

const handleDocumentPointerDown = (event: PointerEvent): void => {
  const target = event.target
  if (!(target instanceof Node)) return
  const menu = getMenu()
  const button = getServiceButton()
  if (menu?.contains(target) || button?.contains(target)) return
  // Список слоёв живёт вне меню, но клик по нему — это работа с меню, а не
  // уход из него: иначе выбор слоя закрывал бы весь список геосервисов.
  if (getOwnedElementById(GO_TO_LAYER_POPUP_ID)?.contains(target)) return
  hideGoToMenu()
}

const handleDocumentKeyDown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape') {
    hideGoToMenu()
  }
}

export const hideGoToMenu = (): void => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
  document.removeEventListener('keydown', handleDocumentKeyDown)
  window.removeEventListener('resize', positionMenu)

  closeLayerPopup()

  const menu = getMenu()
  if (menu) {
    menu.classList.remove(GO_TO_POPUP_VISIBLE_CLASS)
  }
  const button = getServiceButton()
  if (button) {
    button.setAttribute('aria-expanded', 'false')
  }
  hideGoToTooltip()
}

export const showGoToMenu = (): void => {
  const menu = getMenu()
  const button = getServiceButton()
  if (!menu || !button) return

  if (menu.classList.contains(GO_TO_POPUP_VISIBLE_CLASS)) {
    hideGoToMenu()
    return
  }

  syncGoToTheme()
  menu.classList.add(GO_TO_POPUP_VISIBLE_CLASS)
  button.setAttribute('aria-expanded', 'true')
  positionMenu()

  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  document.addEventListener('keydown', handleDocumentKeyDown)
  window.addEventListener('resize', positionMenu)

  hideGoToTooltip()
}
