import type { TranslateFn } from '@/lib/i18n'
import {
  FEED_ALL_FILTER,
  FEED_UNKNOWN_KEY,
  type FeedExtraFilters,
  type FeedFacetOption,
  type FeedFilterState,
} from './core'
import { hidePopup, positionPopupFixed } from './dropdown_popup_position'
import { syncFilterDropdownHeight } from './dropdown_theme'
import {
  type FeedFilterPreset,
  loadFeedFilterPresets,
  makeFeedFilterPreset,
  removeFeedFilterPreset,
  saveFeedFilterPresets,
  upsertFeedFilterPreset,
} from './presets'

export const EXTRA_FILTERS_ROOT_ID = 'yamapper-feeds-extra-filters'
export const AUTHOR_FILTER_SELECT_ID = 'yamapper-feeds-author-filter-select'
export const CATEGORY_FILTER_SELECT_ID = 'yamapper-feeds-category-filter-select'
export const PRESETS_SELECT_ID = 'yamapper-feeds-presets-select'
export const SEARCH_INPUT_ID = 'yamapper-feeds-search-input'

export interface ExtraFilterLabels {
  authorLabel?: string
  categoryLabel?: string
}

export interface ExtraFiltersFacets {
  authors: FeedFacetOption[]
  categories: FeedFacetOption[]
}

export interface ExtraFiltersActiveState {
  active: boolean
  visible: number
  total: number
}

export interface ExtraFiltersController {
  element: HTMLElement
  updateFacets: (facets: ExtraFiltersFacets) => void
  setState: (state: FeedFilterState, labels?: ExtraFilterLabels) => void
  setActiveState: (state: ExtraFiltersActiveState) => void
  syncHeight: (referenceSelect?: HTMLElement | null) => void
  teardown: () => void
}

export interface ExtraFiltersOptions {
  getTranslator: () => TranslateFn
  getCurrentState: () => FeedFilterState
  onChangeExtra: (patch: Partial<FeedExtraFilters>) => void
  onReset: () => void
  onApplyPreset: (preset: FeedFilterPreset) => void
  loadPresets?: () => Promise<FeedFilterPreset[]>
  savePresets?: (presets: readonly FeedFilterPreset[]) => Promise<void>
}

interface SelectShell {
  host: HTMLElement
  button: HTMLButtonElement
  buttonLabel: HTMLSpanElement
  buttonCount: HTMLSpanElement
  popup: HTMLElement
  popupContent: HTMLElement
}

const createSelectShell = (id: string, ariaLabel: string, extraClass: string): SelectShell => {
  const host = document.createElement('span')
  host.id = id
  host.className = `nk-select nk-select_theme_islands nk-select_size_m nmap-feeds-extra-select ${extraClass}`

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'nk-button nk-button_theme_islands nk-button_size_m nk-select__button'
  button.setAttribute('aria-haspopup', 'listbox')
  button.setAttribute('aria-expanded', 'false')
  button.setAttribute('aria-label', ariaLabel)

  const textSpan = document.createElement('span')
  textSpan.className = 'nk-button__text nk-select__text'

  const buttonLabel = document.createElement('span')
  buttonLabel.className = 'nmap-feeds-button-label'
  textSpan.appendChild(buttonLabel)

  const buttonCount = document.createElement('span')
  buttonCount.className = 'nmap-status-count-badge'
  buttonCount.textContent = '0'
  textSpan.appendChild(buttonCount)

  button.appendChild(textSpan)

  const tick = document.createElement('span')
  tick.className = 'nk-select__tick'
  tick.setAttribute('aria-hidden', 'true')
  button.appendChild(tick)

  host.appendChild(button)

  const popup = document.createElement('div')
  popup.id = `${id}-popup`
  popup.className =
    'nk-popup nk-popup_theme_islands nk-popup_restrict-height nmap-feeds-status-popup nmap-feeds-extra-popup'
  popup.style.display = 'none'

  const sizeObserver = document.createElement('div')
  sizeObserver.className = 'nk-size-observer'
  popup.appendChild(sizeObserver)

  const popupContent = document.createElement('div')
  popupContent.className = 'nk-popup__content'
  sizeObserver.appendChild(popupContent)

  return { host, button, buttonLabel, buttonCount, popup, popupContent }
}

interface PopupBehavior {
  open: () => void
  close: () => void
  teardown: () => void
}

const createPopupBehavior = ({
  host,
  button,
  popup,
  onOpen,
}: {
  host: HTMLElement
  button: HTMLButtonElement
  popup: HTMLElement
  onOpen?: () => void
}): PopupBehavior => {
  let isOpen = false

  const handleDocumentPointerDown = (event: MouseEvent | PointerEvent): void => {
    const target = event.target as Node | null
    if (!target) return
    if (host.contains(target) || popup.contains(target)) return
    close()
  }

  const handleWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close()
  }

  const open = (): void => {
    if (isOpen) return
    if (!popup.parentElement) {
      document.body.appendChild(popup)
    }
    for (let i = 0; i < host.style.length; i++) {
      const prop = host.style[i]
      if (prop.startsWith('--nmap-feeds-')) {
        popup.style.setProperty(prop, host.style.getPropertyValue(prop))
      }
    }
    onOpen?.()
    positionPopupFixed({ referenceElement: button, popupElement: popup })
    host.classList.add('nk-select_opened')
    popup.classList.add('nk-popup_visible')
    button.setAttribute('aria-expanded', 'true')
    isOpen = true

    window.setTimeout(() => {
      if (isOpen) {
        document.addEventListener('pointerdown', handleDocumentPointerDown, true)
        window.addEventListener('keydown', handleWindowKeyDown, true)
      }
    }, 50)
  }

  const close = (): void => {
    if (!isOpen) return
    hidePopup(popup)
    host.classList.remove('nk-select_opened')
    button.setAttribute('aria-expanded', 'false')
    isOpen = false
    document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
    window.removeEventListener('keydown', handleWindowKeyDown, true)
  }

  const toggle = (event: Event): void => {
    event.preventDefault()
    event.stopPropagation()
    if (isOpen) close()
    else open()
  }

  button.addEventListener('click', toggle, true)
  button.addEventListener('pointerdown', (event) => {
    event.stopPropagation()
  })
  button.addEventListener('mousedown', (event) => {
    event.stopPropagation()
  })
  button.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      toggle(event)
    }
  })

  return {
    open,
    close,
    teardown: () => {
      close()
      popup.remove()
      host.remove()
    },
  }
}

interface FacetSelectOptions {
  id: string
  ariaLabel: string
  allLabel: string
  unknownLabel: string
  dataAttribute: 'data-author-key' | 'data-category-key'
  extraClass: string
  onSelect: (key: string) => void
}

interface FacetSelectController {
  host: HTMLElement
  setOptions: (options: FeedFacetOption[], selectedKey: string) => void
  syncHeight: (referenceSelect?: HTMLElement | null) => void
  teardown: () => void
}

const createFacetSelect = ({
  id,
  ariaLabel,
  allLabel,
  unknownLabel,
  dataAttribute,
  extraClass,
  onSelect,
}: FacetSelectOptions): FacetSelectController => {
  const shell = createSelectShell(id, ariaLabel, extraClass)
  const menu = document.createElement('div')
  menu.className = 'nk-menu nk-menu_theme_islands nk-menu_mode_radio nk-menu_size_m nk-select__menu'
  menu.setAttribute('role', 'listbox')
  menu.setAttribute('tabindex', '0')
  shell.popupContent.appendChild(menu)

  let options: FeedFacetOption[] = []
  let selectedKey = FEED_ALL_FILTER

  const resolveLabel = (key: string): string => {
    if (key === FEED_ALL_FILTER) return allLabel
    if (key === FEED_UNKNOWN_KEY) return unknownLabel
    const option = options.find((item) => item.key === key)
    return option?.label || key
  }

  const totalCount = (): number => options.reduce((sum, item) => sum + item.count, 0)

  const updateButton = (): void => {
    shell.buttonLabel.textContent = resolveLabel(selectedKey)
    const count =
      selectedKey === FEED_ALL_FILTER
        ? totalCount()
        : (options.find((item) => item.key === selectedKey)?.count ?? 0)
    shell.buttonCount.textContent = String(count)
    shell.host.classList.toggle('nmap-feeds-extra-select_active', selectedKey !== FEED_ALL_FILTER)
  }

  const popupBehavior = createPopupBehavior({
    host: shell.host,
    button: shell.button,
    popup: shell.popup,
    onOpen: () => {
      renderMenu()
    },
  })

  const selectOption = (key: string): void => {
    selectedKey = key
    updateButton()
    popupBehavior.close()
    onSelect(key)
  }

  const renderMenu = (): void => {
    menu.textContent = ''
    const items: FeedFacetOption[] = [
      { key: FEED_ALL_FILTER, label: allLabel, count: totalCount() },
      ...options,
    ]
    for (const item of items) {
      const itemElement = document.createElement('div')
      const isChecked = item.key === selectedKey
      itemElement.className = `nk-menu-item nk-menu__item nk-menu-item_theme_islands nk-menu-item_size_m nk-select__option${
        isChecked ? ' nk-menu-item_checked nk-menu__item_checked' : ''
      }`
      itemElement.setAttribute(dataAttribute, item.key)
      itemElement.setAttribute('data-key', item.key)
      itemElement.setAttribute('role', 'option')
      itemElement.setAttribute('aria-selected', isChecked ? 'true' : 'false')
      itemElement.tabIndex = 0

      const label = document.createElement('span')
      label.className = 'nk-menu__text'
      label.textContent =
        item.key === FEED_UNKNOWN_KEY && !item.label ? unknownLabel : item.label || item.key
      itemElement.appendChild(label)

      const badge = document.createElement('span')
      badge.className = 'nmap-status-count-badge'
      badge.textContent = String(item.count)
      itemElement.appendChild(badge)

      const handleSelect = (event: Event): void => {
        event.preventDefault()
        event.stopPropagation()
        selectOption(item.key)
      }

      itemElement.addEventListener('click', handleSelect, true)
      itemElement.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          handleSelect(event)
          return
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        event.preventDefault()
        event.stopPropagation()
        const optionElements = Array.from(menu.children).filter(
          (child): child is HTMLElement => child instanceof HTMLElement,
        )
        if (optionElements.length === 0) return
        const currentIndex = optionElements.indexOf(itemElement)
        const offset = event.key === 'ArrowDown' ? 1 : -1
        const nextIndex = (currentIndex + offset + optionElements.length) % optionElements.length
        optionElements[nextIndex]?.focus()
      })
      menu.appendChild(itemElement)
    }
  }

  let referenceSelect: HTMLElement | null = null
  syncFilterDropdownHeight(shell.host, null, shell.popup)

  return {
    host: shell.host,
    setOptions: (nextOptions, nextSelectedKey) => {
      options = nextOptions
      selectedKey = nextSelectedKey
      updateButton()
      if (shell.popup.classList.contains('nk-popup_visible')) {
        renderMenu()
      }
    },
    syncHeight: (nextReference) => {
      if (nextReference !== undefined) {
        referenceSelect = nextReference
      }
      syncFilterDropdownHeight(shell.host, referenceSelect, shell.popup)
    },
    teardown: popupBehavior.teardown,
  }
}

/**
 * Создаёт панель расширенных фильтров ленты: автор, категория, поиск,
 * «только не мои», сброс, индикатор активного фильтра и пресеты.
 */
export const createExtraFiltersController = (
  options: ExtraFiltersOptions,
): ExtraFiltersController => {
  const t = (): TranslateFn => options.getTranslator()
  const loadPresets = options.loadPresets ?? loadFeedFilterPresets
  const savePresets = options.savePresets ?? saveFeedFilterPresets

  let currentState: FeedFilterState = options.getCurrentState()
  let authorOptions: FeedFacetOption[] = []
  let categoryOptions: FeedFacetOption[] = []
  let presets: FeedFilterPreset[] = []
  let destroyed = false
  const authorLabels = new Map<string, string>()
  const categoryLabels = new Map<string, string>()

  const root = document.createElement('div')
  root.id = EXTRA_FILTERS_ROOT_ID
  root.className = 'nmap-feeds-extra-filters'

  const authorSelect = createFacetSelect({
    id: AUTHOR_FILTER_SELECT_ID,
    ariaLabel: t()('feedsFilter.authorLabel'),
    allLabel: t()('feedsFilter.allAuthors'),
    unknownLabel: t()('feedsFilter.unknownAuthor'),
    dataAttribute: 'data-author-key',
    extraClass: 'nmap-feeds-author-select',
    onSelect: (key) => options.onChangeExtra({ author: key }),
  })

  const categorySelect = createFacetSelect({
    id: CATEGORY_FILTER_SELECT_ID,
    ariaLabel: t()('feedsFilter.categoryLabel'),
    allLabel: t()('feedsFilter.allCategories'),
    unknownLabel: t()('feedsFilter.unknownCategory'),
    dataAttribute: 'data-category-key',
    extraClass: 'nmap-feeds-category-select',
    onSelect: (key) => options.onChangeExtra({ category: key }),
  })

  const searchWrap = document.createElement('span')
  searchWrap.className = 'nmap-feeds-search-wrap'
  const searchInput = document.createElement('input')
  searchInput.id = SEARCH_INPUT_ID
  searchInput.type = 'search'
  searchInput.className = 'nmap-feeds-search-input'
  searchInput.placeholder = t()('feedsFilter.searchPlaceholder')
  searchInput.setAttribute('aria-label', t()('feedsFilter.searchAria'))
  searchInput.addEventListener('input', () => {
    options.onChangeExtra({ query: searchInput.value })
  })
  searchInput.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape' && searchInput.value) {
      event.preventDefault()
      event.stopPropagation()
      searchInput.value = ''
      options.onChangeExtra({ query: '' })
    }
  })
  searchWrap.appendChild(searchInput)

  const notMineButton = document.createElement('button')
  notMineButton.type = 'button'
  notMineButton.className =
    'nk-button nk-button_theme_islands nk-button_size_m nmap-feeds-filter-btn'
  notMineButton.textContent = t()('feedsFilter.onlyNotMine')
  notMineButton.setAttribute('aria-label', t()('feedsFilter.onlyNotMineAria'))
  notMineButton.setAttribute('aria-pressed', 'false')
  notMineButton.addEventListener(
    'click',
    (event) => {
      event.preventDefault()
      event.stopPropagation()
      options.onChangeExtra({ onlyNotMine: !currentState.onlyNotMine })
    },
    true,
  )
  notMineButton.addEventListener('pointerdown', (event) => event.stopPropagation())
  notMineButton.addEventListener('mousedown', (event) => event.stopPropagation())

  const resetButton = document.createElement('button')
  resetButton.type = 'button'
  resetButton.className =
    'nk-button nk-button_theme_islands nk-button_size_m nmap-feeds-filter-btn nmap-feeds-reset-btn'
  resetButton.textContent = t()('feedsFilter.reset')
  resetButton.setAttribute('aria-label', t()('feedsFilter.resetAria'))
  resetButton.hidden = true
  resetButton.style.display = 'none'
  resetButton.addEventListener(
    'click',
    (event) => {
      event.preventDefault()
      event.stopPropagation()
      options.onReset()
    },
    true,
  )
  resetButton.addEventListener('pointerdown', (event) => event.stopPropagation())
  resetButton.addEventListener('mousedown', (event) => event.stopPropagation())

  const activeIndicator = document.createElement('span')
  activeIndicator.className = 'nmap-feeds-active-indicator'
  activeIndicator.setAttribute('role', 'status')
  activeIndicator.hidden = true
  activeIndicator.style.display = 'none'

  // Пресеты: выпадающий список сохранённых наборов и поле для нового имени.
  const presetsShell = createSelectShell(
    PRESETS_SELECT_ID,
    t()('feedsFilter.presetsAria'),
    'nmap-feeds-presets-select',
  )
  presetsShell.popup.classList.add('nmap-feeds-presets-popup')
  presetsShell.buttonLabel.textContent = t()('feedsFilter.presets')

  const presetList = document.createElement('div')
  presetList.className = 'nmap-feeds-preset-list'
  presetsShell.popupContent.appendChild(presetList)

  const saveRow = document.createElement('div')
  saveRow.className = 'nmap-feeds-preset-save-row'
  const nameInput = document.createElement('input')
  nameInput.type = 'text'
  nameInput.className = 'nmap-feeds-preset-name-input'
  nameInput.placeholder = t()('feedsFilter.presetNamePlaceholder')
  nameInput.setAttribute('aria-label', t()('feedsFilter.presetNameAria'))
  const savePresetButton = document.createElement('button')
  savePresetButton.type = 'button'
  savePresetButton.className = 'nmap-feeds-preset-save-btn'
  savePresetButton.textContent = t()('feedsFilter.savePreset')
  saveRow.appendChild(nameInput)
  saveRow.appendChild(savePresetButton)
  presetsShell.popupContent.appendChild(saveRow)

  const presetsPopup = createPopupBehavior({
    host: presetsShell.host,
    button: presetsShell.button,
    popup: presetsShell.popup,
  })

  const persistPresets = (): void => {
    void Promise.resolve(savePresets(presets)).catch((error: unknown) => {
      console.warn('[yamapper] Не удалось сохранить пресеты фильтров:', error)
    })
  }

  const currentPresetLabels = (): ExtraFilterLabels => {
    const state = options.getCurrentState()
    const authorLabel =
      state.author !== FEED_ALL_FILTER && state.author !== FEED_UNKNOWN_KEY
        ? (authorLabels.get(state.author) ?? '')
        : ''
    const categoryLabel =
      state.category !== FEED_ALL_FILTER && state.category !== FEED_UNKNOWN_KEY
        ? (categoryLabels.get(state.category) ?? '')
        : ''
    return { authorLabel, categoryLabel }
  }

  const renderPresetList = (): void => {
    presetList.textContent = ''
    presetsShell.buttonCount.textContent = String(presets.length)
    if (presets.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'nmap-feeds-preset-empty'
      empty.textContent = t()('feedsFilter.presetsEmpty')
      presetList.appendChild(empty)
      return
    }

    for (const preset of presets) {
      const row = document.createElement('div')
      row.className = 'nmap-feeds-preset-row'
      row.setAttribute('data-preset-id', preset.id)

      const applyButton = document.createElement('button')
      applyButton.type = 'button'
      applyButton.className = 'nmap-feeds-preset-apply'
      applyButton.textContent = preset.name
      applyButton.setAttribute(
        'aria-label',
        t()('feedsFilter.applyPresetAria', { name: preset.name }),
      )
      applyButton.setAttribute('data-preset-name', preset.name)
      applyButton.addEventListener(
        'click',
        (event) => {
          event.preventDefault()
          event.stopPropagation()
          presetsPopup.close()
          options.onApplyPreset(preset)
        },
        true,
      )

      const deleteButton = document.createElement('button')
      deleteButton.type = 'button'
      deleteButton.className = 'nmap-feeds-preset-delete'
      deleteButton.textContent = '×'
      deleteButton.title = t()('feedsFilter.deletePreset')
      deleteButton.setAttribute(
        'aria-label',
        t()('feedsFilter.deletePresetAria', { name: preset.name }),
      )
      deleteButton.addEventListener(
        'click',
        (event) => {
          event.preventDefault()
          event.stopPropagation()
          presets = removeFeedFilterPreset(presets, preset.id)
          renderPresetList()
          persistPresets()
        },
        true,
      )

      row.appendChild(applyButton)
      row.appendChild(deleteButton)
      presetList.appendChild(row)
    }
  }

  const handleSavePreset = (): void => {
    const rawName = nameInput.value.trim()
    const name = rawName || t()('feedsFilter.defaultPresetName', { number: presets.length + 1 })
    const preset = makeFeedFilterPreset(name, options.getCurrentState(), currentPresetLabels())
    presets = upsertFeedFilterPreset(presets, preset)
    nameInput.value = ''
    renderPresetList()
    persistPresets()
  }

  savePresetButton.addEventListener(
    'click',
    (event) => {
      event.preventDefault()
      event.stopPropagation()
      handleSavePreset()
    },
    true,
  )
  nameInput.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      event.stopPropagation()
      handleSavePreset()
    }
  })

  root.appendChild(authorSelect.host)
  root.appendChild(categorySelect.host)
  root.appendChild(searchWrap)
  root.appendChild(notMineButton)
  root.appendChild(activeIndicator)
  root.appendChild(resetButton)
  root.appendChild(presetsShell.host)

  const withSelectedOption = (
    options: FeedFacetOption[],
    selectedKey: string,
    labels: Map<string, string>,
  ): FeedFacetOption[] => {
    if (
      selectedKey === FEED_ALL_FILTER ||
      selectedKey === FEED_UNKNOWN_KEY ||
      options.some((option) => option.key === selectedKey)
    ) {
      return options
    }
    const label = labels.get(selectedKey)
    return label ? [...options, { key: selectedKey, label, count: 0 }] : options
  }

  const syncAuthorDisplay = (): void => {
    authorSelect.setOptions(
      withSelectedOption(authorOptions, currentState.author, authorLabels),
      currentState.author,
    )
  }
  const syncCategoryDisplay = (): void => {
    categorySelect.setOptions(
      withSelectedOption(categoryOptions, currentState.category, categoryLabels),
      currentState.category,
    )
  }

  const setState = (state: FeedFilterState, labels?: ExtraFilterLabels): void => {
    currentState = { ...state }
    if (labels?.authorLabel && state.author !== FEED_ALL_FILTER) {
      authorLabels.set(state.author, labels.authorLabel)
    }
    if (labels?.categoryLabel && state.category !== FEED_ALL_FILTER) {
      categoryLabels.set(state.category, labels.categoryLabel)
    }
    if (searchInput.value !== state.query) {
      searchInput.value = state.query
    }
    const isOnlyNotMine = state.onlyNotMine === true
    notMineButton.setAttribute('aria-pressed', isOnlyNotMine ? 'true' : 'false')
    notMineButton.classList.toggle('nmap-feeds-filter-btn_active', isOnlyNotMine)
    syncAuthorDisplay()
    syncCategoryDisplay()
  }

  const updateFacets = (facets: ExtraFiltersFacets): void => {
    authorOptions = facets.authors
    categoryOptions = facets.categories
    for (const option of authorOptions) {
      if (option.label && option.key !== FEED_UNKNOWN_KEY) {
        authorLabels.set(option.key, option.label)
      }
    }
    for (const option of categoryOptions) {
      if (option.label && option.key !== FEED_UNKNOWN_KEY) {
        categoryLabels.set(option.key, option.label)
      }
    }
    syncAuthorDisplay()
    syncCategoryDisplay()
  }

  const updateActiveState = (state: ExtraFiltersActiveState): void => {
    resetButton.hidden = !state.active
    resetButton.style.display = state.active ? '' : 'none'
    activeIndicator.hidden = !state.active
    activeIndicator.style.display = state.active ? '' : 'none'
    if (state.active) {
      activeIndicator.textContent = t()('feedsFilter.activeIndicator', {
        visible: state.visible,
        total: state.total,
      })
    }
  }

  let referenceSelect: HTMLElement | null = null
  const syncHeight = (nextReference?: HTMLElement | null): void => {
    if (nextReference !== undefined) {
      referenceSelect = nextReference
    }
    authorSelect.syncHeight(referenceSelect)
    categorySelect.syncHeight(referenceSelect)
    syncFilterDropdownHeight(presetsShell.host, referenceSelect, presetsShell.popup)
  }

  void Promise.resolve(loadPresets())
    .then((loaded) => {
      if (destroyed) return
      presets = loaded
      renderPresetList()
    })
    .catch(() => {
      if (!destroyed) {
        presets = []
        renderPresetList()
      }
    })
  renderPresetList()
  setState(currentState)
  syncHeight(null)

  return {
    element: root,
    updateFacets,
    setState,
    setActiveState: updateActiveState,
    syncHeight,
    teardown: () => {
      destroyed = true
      authorSelect.teardown()
      categorySelect.teardown()
      presetsPopup.teardown()
      root.remove()
    },
  }
}
