import type { TranslateFn } from '@/lib/i18n'
import { parseStaticSvg } from '@/lib/parse_static_svg'
import { FEEDS_FILTER_POPUP_ID, HISTORY_PERIOD_OPTIONS, STATUS_FILTER_OPTIONS } from './constants'
import type { FeedStatusId } from './core'
import { getFeedsFilterTranslator } from './translator'

interface DropdownMenuItemState {
  itemElement: HTMLElement
  countBadge: HTMLSpanElement
}

export interface DropdownPeriodDisplayState {
  activeDays: number
  targetDays?: number
  isLoading: boolean
  loadedCardsCount: number
}

interface DropdownMenuComponent {
  popupElement: HTMLElement
  menuElement: HTMLElement
  itemMap: Map<FeedStatusId, DropdownMenuItemState>
  updatePeriodDisplay: (state: DropdownPeriodDisplayState) => void
}

interface DropdownMenuOptions {
  initialFilter: FeedStatusId
  initialDays?: number
  onSelect: (status: FeedStatusId) => void
  onSelectPeriod?: (days: number) => void
  onStopLoading?: () => void
  translate?: TranslateFn
}

export const createDropdownMenu = ({
  initialFilter,
  initialDays,
  onSelect,
  onSelectPeriod,
  onStopLoading,
  translate = getFeedsFilterTranslator(),
}: DropdownMenuOptions): DropdownMenuComponent => {
  const popup = document.createElement('div')
  popup.id = FEEDS_FILTER_POPUP_ID
  popup.className =
    'nk-popup nk-popup_theme_islands nk-popup_restrict-height nmap-feeds-status-popup'
  popup.style.display = 'none'

  const sizeObserver = document.createElement('div')
  sizeObserver.className = 'nk-size-observer'
  popup.appendChild(sizeObserver)

  const popupContent = document.createElement('div')
  popupContent.className = 'nk-popup__content'
  sizeObserver.appendChild(popupContent)

  const menu = document.createElement('div')
  menu.className = 'nk-menu nk-menu_theme_islands nk-menu_mode_radio nk-menu_size_m nk-select__menu'
  menu.setAttribute('role', 'listbox')
  menu.setAttribute('tabindex', '0')
  popupContent.appendChild(menu)

  const itemMap = new Map<FeedStatusId, DropdownMenuItemState>()

  STATUS_FILTER_OPTIONS.forEach((opt) => {
    const item = document.createElement('div')
    item.className = `nk-menu-item nk-menu__item nk-menu-item_theme_islands nk-menu-item_size_m nk-select__option ${
      opt.id === initialFilter ? 'nk-menu-item_checked nk-menu__item_checked' : ''
    }`
    item.dataset.status = opt.id
    item.setAttribute('role', 'option')
    item.setAttribute('aria-selected', opt.id === initialFilter ? 'true' : 'false')

    if (opt.iconClass && opt.svgMarkup) {
      const icon = document.createElement('span')
      icon.className = opt.iconClass
      icon.setAttribute('aria-hidden', 'true')
      icon.appendChild(parseStaticSvg(opt.svgMarkup))
      item.appendChild(icon)
    }

    const label = document.createElement('span')
    label.className = 'nk-menu__text'
    label.textContent = translate(opt.labelKey)
    item.appendChild(label)

    const badge = document.createElement('span')
    badge.className = 'nmap-status-count-badge'
    badge.textContent = '0'
    item.appendChild(badge)

    item.addEventListener(
      'click',
      (event) => {
        event.preventDefault()
        event.stopPropagation()
        onSelect(opt.id)
      },
      true,
    )

    itemMap.set(opt.id, { itemElement: item, countBadge: badge })
    menu.appendChild(item)
  })

  // Секция выбора периода истории правок
  const periodSection = document.createElement('div')
  periodSection.className = 'nmap-feeds-period-section'

  const periodHeader = document.createElement('div')
  periodHeader.className = 'nmap-feeds-period-header'
  periodHeader.textContent = translate('feedsFilter.periodHistory')
  periodSection.appendChild(periodHeader)

  const periodButtonsContainer = document.createElement('div')
  periodButtonsContainer.className = 'nmap-feeds-period-buttons'

  const periodButtonsMap = new Map<number, HTMLButtonElement>()

  HISTORY_PERIOD_OPTIONS.forEach((days) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    const isInitiallyActive = initialDays !== undefined && days === initialDays
    btn.className = `nmap-feeds-period-btn ${isInitiallyActive ? 'nmap-feeds-period-btn_active' : ''}`
    btn.textContent = translate('feedsFilter.periodDays', { days })
    btn.setAttribute('aria-label', translate('feedsFilter.periodDaysAria', { days }))
    btn.setAttribute('aria-pressed', isInitiallyActive ? 'true' : 'false')

    btn.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      onSelectPeriod?.(days)
    })

    periodButtonsMap.set(days, btn)
    periodButtonsContainer.appendChild(btn)
  })
  periodSection.appendChild(periodButtonsContainer)

  const statusRow = document.createElement('div')
  statusRow.className = 'nmap-feeds-period-status-row'

  const statusText = document.createElement('span')
  statusText.className = 'nmap-feeds-period-status-text'
  statusText.textContent = initialDays
    ? translate('feedsFilter.periodLabel', { days: initialDays })
    : translate('feedsFilter.periodDefault')
  statusRow.appendChild(statusText)

  const stopBtn = document.createElement('button')
  stopBtn.type = 'button'
  stopBtn.className = 'nmap-feeds-period-stop-btn'
  stopBtn.textContent = translate('feedsFilter.stopLoading')
  stopBtn.style.display = 'none'
  stopBtn.setAttribute('aria-label', translate('feedsFilter.stopLoadingAria'))

  stopBtn.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    onStopLoading?.()
  })
  statusRow.appendChild(stopBtn)

  periodSection.appendChild(statusRow)
  popupContent.appendChild(periodSection)

  const updatePeriodDisplay = (state: DropdownPeriodDisplayState): void => {
    periodButtonsMap.forEach((btn, days) => {
      const isActive = days === state.activeDays
      btn.classList.toggle('nmap-feeds-period-btn_active', isActive)
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false')
    })

    if (state.isLoading) {
      const targetDays = state.targetDays ?? state.activeDays
      statusText.textContent = translate('feedsFilter.loadingStatus', {
        days: targetDays,
        count: state.loadedCardsCount,
      })
      stopBtn.style.display = 'inline-block'
    } else if (state.activeDays) {
      statusText.textContent = translate('feedsFilter.loadedStatus', {
        days: state.activeDays,
        count: state.loadedCardsCount,
      })
      stopBtn.style.display = 'none'
    } else {
      statusText.textContent = translate('feedsFilter.periodDefault')
      stopBtn.style.display = 'none'
    }
  }

  return { popupElement: popup, menuElement: menu, itemMap, updatePeriodDisplay }
}
