import { createTranslator, type TranslateFn } from '@/lib/i18n'
import { readCurrentUserIdentity } from './card_metadata'
import {
  createDefaultFeedExtraFilters,
  type FeedExtraFilters,
  type FeedFilterState,
  normalizeFeedFilterState,
} from './core'
import { createExtraFiltersController, type ExtraFiltersController } from './extra_filter_controls'
import { analyzeFeedMutations, isFeedContainerReadyForFilter } from './feed_mutation_scanner'
import {
  type ActionFilterDropdownController,
  applyCombinedFeedFilterToDom,
  attachActionFilterDropdownToDom,
  attachExtraFiltersToDom,
  attachFilterDropdownToDom,
  createActionFilterDropdownElement,
  createFeedDailyLoader,
  createFilterDropdownElement,
  FEED_HIDDEN_CLASS,
  FEEDS_ACTION_FILTER_POPUP_ID,
  FEEDS_ACTION_FILTER_SELECT_ID,
  FEEDS_FILTER_POPUP_ID,
  FEEDS_FILTER_SELECT_ID,
  type FeedActionId,
  type FeedDailyLoaderController,
  type FeedStatusId,
  type FilterDropdownController,
  findActionFilterContainer,
  findFeedContainer,
  findTargetSelect,
  isEditsModeSelected,
  isElementVisible,
} from './index'
import type { FeedFilterPreset } from './presets'

export interface FeedFilterDomAdapterOptions {
  getTranslator?: () => TranslateFn
}

export class FeedFilterDomAdapter {
  private currentFilter: FeedStatusId = 'all'
  private currentActionFilter: FeedActionId = 'all'
  private currentExtraFilters: FeedExtraFilters = createDefaultFeedExtraFilters()
  private currentObserver: MutationObserver | null = null
  private activeFeedContainer: HTMLElement | null = null
  private currentDropdownController: FilterDropdownController | null = null
  private currentActionDropdownController: ActionFilterDropdownController | null = null
  private currentExtraFiltersController: ExtraFiltersController | null = null
  private currentDailyLoader: FeedDailyLoaderController | null = null
  private readonly getTranslator: () => TranslateFn
  /** Идёт подгрузка периода: фильтр сносить нельзя, она оборвётся. */
  private isFeedLoading = false

  constructor(options?: FeedFilterDomAdapterOptions) {
    const fallback = createTranslator('ru')
    this.getTranslator = options?.getTranslator ?? (() => fallback)
  }

  public getActiveContainer(): HTMLElement | null {
    return this.activeFeedContainer
  }

  public getDropdownController(): FilterDropdownController | null {
    return this.currentDropdownController
  }

  public getActionDropdownController(): ActionFilterDropdownController | null {
    return this.currentActionDropdownController
  }

  public isFeedLoadingNow(): boolean {
    return this.isFeedLoading
  }

  public checkAndAttach(isFeatureEnabled: boolean): void {
    if (!isFeatureEnabled) {
      return
    }

    const container = findFeedContainer()
    const { ready } = isFeedContainerReadyForFilter(container)
    if (!ready || !container) {
      this.removeFilterDropdownUnlessLoading()
      return
    }

    this.attachFilterToContainer(container, isFeatureEnabled)
  }

  /**
   * Снимает фильтр, если не идёт подгрузка.
   *
   * Во время подгрузки DOM ленты транзиентно «не готов»: карточки пересоздаются,
   * селект на миг пропадает. Снос фильтра в этот момент оборвал бы загрузку.
   */
  private removeFilterDropdownUnlessLoading(): void {
    if (this.isFeedLoading) {
      return
    }
    this.removeFilterDropdown()
  }

  private getCurrentFilterState(): FeedFilterState {
    return {
      status: this.currentFilter,
      action: this.currentActionFilter,
      ...this.currentExtraFilters,
    }
  }

  private isAnyFilterActive(): boolean {
    const state = this.getCurrentFilterState()
    return (
      state.status !== 'all' ||
      state.action !== 'all' ||
      state.author !== 'all' ||
      state.category !== 'all' ||
      state.query.trim() !== '' ||
      state.onlyNotMine
    )
  }

  /** Применяет текущие фильтры к DOM. */
  private applyFilters(container: HTMLElement): void {
    const { statusStats, actionStats, authorOptions, categoryOptions, visibleCount, totalCount } =
      applyCombinedFeedFilterToDom({
        container,
        statusFilter: this.currentFilter,
        actionFilter: this.currentActionFilter,
        extraFilters: this.currentExtraFilters,
        currentUser: readCurrentUserIdentity(document),
      })
    this.currentDropdownController?.updateCounters(statusStats)
    this.currentActionDropdownController?.updateCounters(actionStats)
    this.currentExtraFiltersController?.updateFacets({
      authors: authorOptions,
      categories: categoryOptions,
    })
    this.currentExtraFiltersController?.setState(this.getCurrentFilterState())
    this.currentExtraFiltersController?.setActiveState({
      active: this.isAnyFilterActive(),
      visible: visibleCount,
      total: totalCount,
    })
  }

  private refreshFilters(): void {
    if (this.activeFeedContainer) {
      this.applyFilters(this.activeFeedContainer)
    }
  }

  private resetFilterState(): void {
    this.currentFilter = 'all'
    this.currentActionFilter = 'all'
    this.currentExtraFilters = createDefaultFeedExtraFilters()
  }

  private resetAllFilters(): void {
    this.resetFilterState()
    this.currentDropdownController?.setActiveFilter('all')
    this.currentActionDropdownController?.setActiveFilter('all')
    this.currentExtraFiltersController?.setState(this.getCurrentFilterState())
    this.refreshFilters()
  }

  private applyPreset(preset: FeedFilterPreset): void {
    const state = normalizeFeedFilterState(preset)
    this.currentFilter = state.status
    this.currentActionFilter = state.action
    this.currentExtraFilters = {
      author: state.author,
      category: state.category,
      query: state.query,
      onlyNotMine: state.onlyNotMine,
    }
    this.currentDropdownController?.setActiveFilter(state.status)
    this.currentActionDropdownController?.setActiveFilter(state.action)
    this.currentExtraFiltersController?.setState(this.getCurrentFilterState(), {
      authorLabel: preset.authorLabel,
      categoryLabel: preset.categoryLabel,
    })
    this.refreshFilters()
  }

  /**
   * Временно раскрывает карточки, скрытые фильтром, чтобы было что прокручивать.
   *
   * Нужна, когда фильтр оставил так мало видимых карточек, что лента перестала
   * переполняться и дозагрузка не запускается.
   */
  private revealHiddenCards = (): (() => void) | undefined => {
    const container = this.activeFeedContainer
    if (!container) {
      return undefined
    }

    const hiddenCards = container.querySelectorAll<HTMLElement>(`.${FEED_HIDDEN_CLASS}`)
    if (hiddenCards.length === 0) {
      return undefined
    }

    hiddenCards.forEach((card) => {
      card.classList.remove(FEED_HIDDEN_CLASS)
    })

    return () => this.applyFilters(container)
  }

  public removeFilterDropdown = (): void => {
    this.disconnectFeedObserver()

    // Снимаем фильтр целиком: подгрузка больше не продолжится.
    this.isFeedLoading = false
    this.resetFilterState()

    if (this.currentDropdownController) {
      this.currentDropdownController.teardown()
      this.currentDropdownController = null
    }

    if (this.currentActionDropdownController) {
      this.currentActionDropdownController.teardown()
      this.currentActionDropdownController = null
    }

    if (this.currentExtraFiltersController) {
      this.currentExtraFiltersController.teardown()
      this.currentExtraFiltersController = null
    }

    document.querySelectorAll('.nmap-feeds-extra-filters').forEach((element) => {
      element.remove()
    })
    document.querySelectorAll('.nmap-feeds-extra-popup').forEach((element) => {
      element.remove()
    })

    const existingSelect = document.getElementById(FEEDS_FILTER_SELECT_ID)
    if (existingSelect) {
      existingSelect.remove()
    }

    const existingPopup = document.getElementById(FEEDS_FILTER_POPUP_ID)
    if (existingPopup) {
      existingPopup.remove()
    }

    const existingActionSelect = document.getElementById(FEEDS_ACTION_FILTER_SELECT_ID)
    if (existingActionSelect) {
      existingActionSelect.remove()
    }

    const existingActionPopup = document.getElementById(FEEDS_ACTION_FILTER_POPUP_ID)
    if (existingActionPopup) {
      existingActionPopup.remove()
    }

    const hiddenCards = document.querySelectorAll('.yamapper-feed-event-hidden')
    hiddenCards.forEach((card) => {
      card.classList.remove('yamapper-feed-event-hidden')
    })
  }

  public disconnectFeedObserver(): void {
    if (this.currentObserver) {
      this.currentObserver.disconnect()
      this.currentObserver = null
    }
    if (this.currentDailyLoader) {
      this.currentDailyLoader.teardown()
      this.currentDailyLoader = null
    }
    this.activeFeedContainer = null
  }

  public attachFilterToContainer(feedContainer: HTMLElement, isFeatureEnabled: boolean): void {
    if (!isFeatureEnabled) {
      return
    }

    // Текущая лента закрылась или перерисовалась: старое состояние не пригодно.
    if (this.activeFeedContainer && !isElementVisible(this.activeFeedContainer)) {
      const previousContainer = this.activeFeedContainer
      this.disconnectFeedObserver()
      this.currentDropdownController?.teardown()
      this.currentDropdownController = null
      this.currentActionDropdownController?.teardown()
      this.currentActionDropdownController = null
      this.currentExtraFiltersController?.teardown()
      this.currentExtraFiltersController = null
      previousContainer.querySelectorAll<HTMLElement>(`.${FEED_HIDDEN_CLASS}`).forEach((card) => {
        card.classList.remove(FEED_HIDDEN_CLASS)
      })
      this.resetFilterState()
    }

    const { ready, targetSelect } = isFeedContainerReadyForFilter(feedContainer)
    if (!ready || !targetSelect) {
      this.removeFilterDropdownUnlessLoading()
      return
    }

    if (
      this.activeFeedContainer === feedContainer &&
      isElementVisible(feedContainer) &&
      this.currentDailyLoader &&
      this.currentDropdownController?.element.isConnected &&
      (!this.currentExtraFiltersController ||
        this.currentExtraFiltersController.element.isConnected ||
        !findActionFilterContainer(feedContainer)) &&
      targetSelect.nextElementSibling === this.currentDropdownController.element
    ) {
      return
    }

    this.activeFeedContainer = feedContainer

    if (!this.currentDropdownController) {
      this.currentDropdownController = createFilterDropdownElement(
        (selectedStatus) => {
          // Фильтр применяется сразу: подгрузка периода продолжается в фоне.
          this.currentFilter = selectedStatus
          this.refreshFilters()
        },
        this.currentFilter,
        {
          onPeriodChange: (days) => {
            void this.currentDailyLoader?.loadUpToDays(days)
          },
          onStopLoading: () => {
            this.currentDailyLoader?.stopLoading()
          },
        },
      )
    }

    if (!this.currentActionDropdownController) {
      this.currentActionDropdownController = createActionFilterDropdownElement((selectedAction) => {
        this.currentActionFilter = selectedAction
        this.refreshFilters()
      }, this.currentActionFilter)
    }

    if (!this.currentExtraFiltersController) {
      this.currentExtraFiltersController = createExtraFiltersController({
        getTranslator: () => this.getTranslator(),
        getCurrentState: () => this.getCurrentFilterState(),
        onChangeExtra: (patch) => {
          this.currentExtraFilters = { ...this.currentExtraFilters, ...patch }
          this.refreshFilters()
        },
        onReset: () => this.resetAllFilters(),
        onApplyPreset: (preset) => this.applyPreset(preset),
      })
    }

    const isAttached = attachFilterDropdownToDom(
      this.currentDropdownController.element,
      feedContainer,
    )

    if (!isAttached) {
      this.removeFilterDropdown()
      return
    }

    // Прикрепляем фильтр действий к секции nk-user-events-view__filters при ее наличии
    attachActionFilterDropdownToDom(this.currentActionDropdownController.element, feedContainer)
    attachExtraFiltersToDom(this.currentExtraFiltersController.element, feedContainer)
    this.currentExtraFiltersController.syncHeight(findTargetSelect(feedContainer))

    this.refreshFilters()

    if (!this.currentDailyLoader || !this.currentObserver) {
      this.disconnectFeedObserver()
      this.activeFeedContainer = feedContainer
      this.isFeedLoading = false

      this.currentDailyLoader = createFeedDailyLoader(feedContainer, {
        autoStart: false,
        revealHiddenCards: this.revealHiddenCards,
        onStateChange: (isLoading) => {
          this.isFeedLoading = isLoading
          this.currentDropdownController?.setLoadingState(isLoading)
          // После завершения пересчитываем счётчики: в ленте появились новые карточки.
          if (!isLoading) {
            this.refreshFilters()
          }
        },
        onProgress: (progress) => {
          this.currentDropdownController?.updatePeriodState({
            activeDays: progress.targetDays,
            targetDays: progress.targetDays,
            isLoading: !progress.isFinished,
            loadedCardsCount: progress.loadedCardsCount,
          })
        },
      })

      this.currentObserver = new MutationObserver((mutations) => {
        const { hasNewEventCards, shouldCheckPlacement } = analyzeFeedMutations(mutations)

        if (shouldCheckPlacement && this.activeFeedContainer) {
          const currentTarget = findTargetSelect(this.activeFeedContainer)
          if (!currentTarget || !isEditsModeSelected(currentTarget)) {
            this.removeFilterDropdownUnlessLoading()
            return
          }
          if (this.currentDropdownController) {
            attachFilterDropdownToDom(
              this.currentDropdownController.element,
              this.activeFeedContainer,
            )
          }
          if (this.currentActionDropdownController) {
            attachActionFilterDropdownToDom(
              this.currentActionDropdownController.element,
              this.activeFeedContainer,
            )
          }
          if (this.currentExtraFiltersController) {
            attachExtraFiltersToDom(
              this.currentExtraFiltersController.element,
              this.activeFeedContainer,
            )
          }
        }

        if (hasNewEventCards) {
          this.refreshFilters()
        }
      })

      this.currentObserver.observe(feedContainer, {
        childList: true,
        subtree: true,
        characterData: true,
      })
    }
  }

  public syncHeight(): void {
    this.currentDropdownController?.syncHeight()
    this.currentActionDropdownController?.syncHeight()
    this.currentExtraFiltersController?.syncHeight()
  }
}
