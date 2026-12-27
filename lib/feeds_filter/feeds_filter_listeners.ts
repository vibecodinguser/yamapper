import { scheduleFrame } from './frame_scheduler'
import { CLICK_RETRY_DELAYS_MS, isFeedTriggerClick } from './lifecycle_config'

interface FeedFilterListenersOptions {
  isFeatureEnabled: () => boolean
  checkAndAttachFilter: () => void
  syncHeight: () => void
  /** Уже ли фильтр смонтирован в видимой ленте: позволяет не делать лишние ретраи. */
  isFilterAttached?: () => boolean
}

/**
 * Прикрепляет слушатели кликов по триггерам ленты и ресайза окна для синхронизации высоты селекта.
 */
export const attachFeedFilterDomListeners = ({
  isFeatureEnabled,
  checkAndAttachFilter,
  syncHeight,
  isFilterAttached,
}: FeedFilterListenersOptions): (() => void) => {
  let pendingRetries: ReturnType<typeof setTimeout>[] = []
  let cancelResize: (() => void) | null = null

  const cancelPendingRetries = (): void => {
    for (const timer of pendingRetries) {
      clearTimeout(timer)
    }
    pendingRetries = []
  }

  const handleDocumentClick = (event: MouseEvent): void => {
    if (!isFeatureEnabled()) {
      return
    }

    const target = event.target instanceof Element ? event.target : null
    if (!isFeedTriggerClick(target)) {
      return
    }
    if (isFilterAttached?.()) {
      return
    }

    // Новый клик отменяет таймеры прошлого: иначе они копятся и дают лишние обходы DOM.
    cancelPendingRetries()
    CLICK_RETRY_DELAYS_MS.forEach((delay) => {
      const timer = setTimeout(() => {
        pendingRetries = pendingRetries.filter((item) => item !== timer)
        if (!isFeatureEnabled()) return
        if (isFilterAttached?.()) {
          cancelPendingRetries()
          return
        }
        checkAndAttachFilter()
      }, delay)
      pendingRetries.push(timer)
    })
  }

  const handleWindowResize = (): void => {
    if (!isFeatureEnabled() || cancelResize) {
      return
    }
    cancelResize = scheduleFrame(() => {
      cancelResize = null
      if (isFeatureEnabled()) {
        syncHeight()
      }
    })
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', handleDocumentClick, true)
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', handleWindowResize)
  }

  return () => {
    cancelPendingRetries()
    cancelResize?.()
    cancelResize = null

    if (typeof document !== 'undefined') {
      document.removeEventListener('click', handleDocumentClick, true)
    }

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', handleWindowResize)
    }
  }
}
