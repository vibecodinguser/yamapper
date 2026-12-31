import { FEEDS_FILTER_SELECT_ID } from './constants'
import { findFeedContainer, isElementVisible } from './container_finder'
import { FeedFilterDomAdapter } from './dom_lifecycle_adapter'
import { attachFilterDropdownToDom, findActionFilterContainer } from './dom_mount'
import { ensureFeedFilterStyles, removeFeedFilterStyles } from './dropdown_styles'
import { hasRelevantFeedMutation, isFeedContainerReadyForFilter } from './feed_mutation_scanner'
import { attachFeedFilterDomListeners } from './feeds_filter_listeners'
import type { FeedFilterLifecycleOptions, StorageChangeEmitter } from './lifecycle_config'
import { createRetryScheduler, type RetrySchedulerController } from './retry_scheduler'
import { FEEDS_FILTER_ENABLED_STORAGE_KEY, getStoredFeedsFilterEnabled } from './storage'

export * from './dom_lifecycle_adapter'
export * from './feed_mutation_scanner'
export * from './feeds_filter_listeners'
export * from './lifecycle_config'
export * from './retry_scheduler'

/**
 * Управляет полным жизненным циклом фильтра ленты правок:
 * DOM-наблюдатели, таймеры ретраев, слушатели событий и интеграция со storage.
 */
export class FeedFilterLifecycleManager {
  private isFeatureEnabled = false
  private readonly domAdapter = new FeedFilterDomAdapter()
  private bodyObserver: MutationObserver | null = null
  private readonly retryScheduler: RetrySchedulerController
  private readonly storageEmitter?: StorageChangeEmitter
  private cleanupDomListeners?: () => void

  constructor(options?: FeedFilterLifecycleOptions) {
    this.storageEmitter = options?.storage
    this.retryScheduler = createRetryScheduler({
      onRetry: () => this.checkAndAttachFilter(),
      onHeartbeatTick: () => this.handleHeartbeatTick(),
    })
  }

  public async start(): Promise<void> {
    ensureFeedFilterStyles()

    this.setupBodyObserver()
    this.checkAndAttachFilter()
    this.retryScheduler.start()
    this.setupEventListeners()

    await this.initSettings()
  }

  public stop(): void {
    if (this.cleanupDomListeners) {
      this.cleanupDomListeners()
      this.cleanupDomListeners = undefined
    }

    if (this.storageEmitter) {
      this.storageEmitter.onChanged.removeListener(this.handleStorageChange)
    }

    this.retryScheduler.stop()

    if (this.bodyObserver) {
      this.bodyObserver.disconnect()
      this.bodyObserver = null
    }

    this.removeFilterDropdown()
    removeFeedFilterStyles()
  }

  public setFeatureEnabled(enabled: boolean): void {
    this.isFeatureEnabled = enabled
    if (this.isFeatureEnabled) {
      this.checkAndAttachFilter()
    } else {
      this.removeFilterDropdown()
    }
  }

  public isEnabled(): boolean {
    return this.isFeatureEnabled
  }

  public checkAndAttachFilter = (): void => {
    this.domAdapter.checkAndAttach(this.isFeatureEnabled)
  }

  public removeFilterDropdown = (): void => {
    this.domAdapter.removeFilterDropdown()
  }

  private setupBodyObserver(): void {
    if (typeof document === 'undefined') {
      return
    }

    this.bodyObserver = new MutationObserver((mutations) => {
      if (!this.isFeatureEnabled) {
        return
      }

      if (!hasRelevantFeedMutation(mutations, this.domAdapter.getActiveContainer())) {
        return
      }

      const container = findFeedContainer()
      const { ready, targetSelect } = isFeedContainerReadyForFilter(container)
      if (!ready || !container || !targetSelect) {
        // Пока идёт подгрузка, DOM ленты транзиентно не готов — не сносим фильтр.
        if (this.domAdapter.isFeedLoadingNow()) {
          return
        }
        if (
          this.domAdapter.getActiveContainer() ||
          document.getElementById(FEEDS_FILTER_SELECT_ID)
        ) {
          this.removeFilterDropdown()
        }
        return
      }

      const existingSelect = document.getElementById(FEEDS_FILTER_SELECT_ID)
      const actionSelect = this.domAdapter.getActionDropdownController()?.element
      const actionMissing = Boolean(
        actionSelect && !actionSelect.isConnected && findActionFilterContainer(container),
      )
      if (
        !existingSelect?.isConnected ||
        container !== this.domAdapter.getActiveContainer() ||
        actionMissing
      ) {
        this.domAdapter.attachFilterToContainer(container, this.isFeatureEnabled, targetSelect)
      } else if (targetSelect.nextElementSibling !== existingSelect) {
        attachFilterDropdownToDom(existingSelect, container)
      }
    })

    this.bodyObserver.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    })
  }

  private handleHeartbeatTick(): void {
    if (!this.isFeatureEnabled) {
      return
    }

    // Быстрый путь: в стабильном состоянии не сканируем документ каждую секунду.
    const activeContainer = this.domAdapter.getActiveContainer()
    const existingSelect = document.getElementById(FEEDS_FILTER_SELECT_ID)
    const actionSelect = this.domAdapter.getActionDropdownController()?.element
    const actionMissingInSection = Boolean(
      activeContainer &&
        actionSelect &&
        !actionSelect.isConnected &&
        findActionFilterContainer(activeContainer),
    )
    if (
      activeContainer?.isConnected &&
      isElementVisible(activeContainer) &&
      existingSelect?.isConnected &&
      activeContainer.contains(existingSelect) &&
      !actionMissingInSection
    ) {
      return
    }

    const container = findFeedContainer()
    const { ready, targetSelect } = isFeedContainerReadyForFilter(container)
    if (!ready || !container || !targetSelect) {
      // Heartbeat не должен обрывать активную подгрузку из-за транзиентного состояния DOM.
      if (this.domAdapter.isFeedLoadingNow()) {
        return
      }
      if (this.domAdapter.getActiveContainer() || existingSelect) {
        this.removeFilterDropdown()
      }
      return
    }

    const missingActionInFoundContainer = Boolean(
      actionSelect && !actionSelect.isConnected && findActionFilterContainer(container),
    )
    if (
      !existingSelect?.isConnected ||
      container !== this.domAdapter.getActiveContainer() ||
      missingActionInFoundContainer
    ) {
      this.domAdapter.attachFilterToContainer(container, this.isFeatureEnabled, targetSelect)
    }
  }

  private async initSettings(): Promise<void> {
    try {
      this.isFeatureEnabled = await getStoredFeedsFilterEnabled()
      if (this.isFeatureEnabled) {
        this.checkAndAttachFilter()
      } else {
        this.removeFilterDropdown()
      }
    } catch (error: unknown) {
      console.warn('[yamapper] FeedsFilter init failed:', error)
    }
  }

  private setupEventListeners(): void {
    if (this.storageEmitter) {
      this.storageEmitter.onChanged.addListener(this.handleStorageChange)
    }

    this.cleanupDomListeners = attachFeedFilterDomListeners({
      isFeatureEnabled: () => this.isFeatureEnabled,
      checkAndAttachFilter: this.checkAndAttachFilter,
      syncHeight: () => this.domAdapter.syncHeight(),
      isFilterAttached: () => this.domAdapter.isFilterAttached(),
    })
  }

  private handleStorageChange = (
    changes: Record<string, { newValue?: unknown }>,
    area: string,
  ): void => {
    if (area === 'local' && FEEDS_FILTER_ENABLED_STORAGE_KEY in changes) {
      const nextValue = changes[FEEDS_FILTER_ENABLED_STORAGE_KEY]?.newValue
      if (typeof nextValue === 'boolean') {
        this.setFeatureEnabled(nextValue)
      }
    }
  }
}
