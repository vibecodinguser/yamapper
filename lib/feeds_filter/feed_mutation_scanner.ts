import { findTargetSelect } from './dom_mount'
import { containsOwnFeedFilterNode, isOwnFeedFilterNode } from './own_nodes'
import { isEditsModeSelected } from './target_select_validator'

interface MutationAnalysisResult {
  hasNewEventCards: boolean
  hasCardUpdates: boolean
  hasRemovedEventCards: boolean
  shouldCheckPlacement: boolean
}

const FEED_CONTAINER_SELECTOR = [
  '.nk-user-feeds-view',
  '.nk-user-feed-view',
  '.nk-feeds-view',
  '.nk-feed-view',
  '.nk-events-view',
  '.nk-sidebar-view',
  '[class*="user-feed"]',
  '[class*="feeds-view"]',
  '[class*="events-view"]',
].join(', ')

const FEED_CHROME_SELECTOR = [
  '.nk-select',
  '[class*="nk-select"]',
  '.nk-user-feeds-view__header',
  '[class*="feeds-view__header"]',
  '[class*="feed-header"]',
  '[class*="sidebar-view__header"]',
  '.nk-user-events-view__filters',
  '[class*="events-view__filters"]',
].join(', ')

const FEED_ANY_SELECTOR = [
  FEED_CONTAINER_SELECTOR,
  FEED_CHROME_SELECTOR,
  '.nk-event-view',
  '[class*="event-view"]',
].join(', ')

const SELECT_SELECTOR = '.nk-select, [class*="nk-select"]'
const EVENT_VIEW_SELECTOR = '.nk-event-view, [class*="event-view"]'

const getParentElement = (node: Node): HTMLElement | null => {
  if (node instanceof HTMLElement) return node
  return node.parentElement
}

const isFeedChromeMutationTarget = (
  target: HTMLElement | null,
  activeContainer?: HTMLElement | null,
): boolean => {
  if (!target) return false

  const chrome = target.closest(FEED_CHROME_SELECTOR)
  if (!chrome) return false
  if (activeContainer?.contains(chrome)) return true
  return Boolean(chrome.closest(FEED_CONTAINER_SELECTOR))
}

/**
 * Отбирает мутации документа, которые могут повлиять на жизненный цикл фильтра ленты.
 *
 * Посторонние изменения карты, карточек внутри уже открытой ленты и собственных
 * контролов расширения не должны запускать полный обход документа.
 */
export const hasRelevantFeedMutation = (
  mutations: MutationRecord[],
  activeContainer?: HTMLElement | null,
): boolean => {
  for (const mutation of mutations) {
    const target = getParentElement(mutation.target)
    if (isOwnFeedFilterNode(mutation.target)) {
      continue
    }

    if (mutation.type === 'characterData') {
      if (isFeedChromeMutationTarget(target, activeContainer)) {
        return true
      }
      continue
    }

    for (const node of Array.from(mutation.addedNodes)) {
      if (!(node instanceof Element)) continue
      if (isOwnFeedFilterNode(node)) continue

      if (activeContainer?.contains(node)) {
        if (node.matches(FEED_CHROME_SELECTOR) || node.querySelector(FEED_CHROME_SELECTOR)) {
          return true
        }
        continue
      }

      if (node.matches(FEED_ANY_SELECTOR) || node.querySelector(FEED_ANY_SELECTOR)) {
        return true
      }
    }

    for (const node of Array.from(mutation.removedNodes)) {
      if (!(node instanceof Element)) continue
      if (isOwnFeedFilterNode(node)) continue

      if (activeContainer && (node === activeContainer || node.contains(activeContainer))) {
        return true
      }

      if (activeContainer?.contains(node)) {
        if (node.matches(FEED_CHROME_SELECTOR) || node.querySelector(FEED_CHROME_SELECTOR)) {
          return true
        }
        continue
      }

      if (node.matches(FEED_ANY_SELECTOR) || node.querySelector(FEED_ANY_SELECTOR)) {
        return true
      }
    }
  }

  return false
}

export const analyzeFeedMutations = (mutations: MutationRecord[]): MutationAnalysisResult => {
  let hasNewEventCards = false
  let hasCardUpdates = false
  let hasRemovedEventCards = false
  let shouldCheckPlacement = false

  for (const mutation of mutations) {
    const target = getParentElement(mutation.target)
    if (isOwnFeedFilterNode(mutation.target)) {
      continue
    }

    if (mutation.type === 'characterData') {
      if (target?.closest('.nk-event-view')) {
        hasCardUpdates = true
      } else if (target?.closest(FEED_CHROME_SELECTOR)) {
        shouldCheckPlacement = true
      }
      continue
    }

    const targetCard = target?.closest('.nk-event-view') ?? null

    for (const node of Array.from(mutation.addedNodes)) {
      if (!(node instanceof Element)) continue
      if (isOwnFeedFilterNode(node)) continue

      if (targetCard) {
        hasCardUpdates = true
        continue
      }

      if (node.matches(SELECT_SELECTOR) || node.querySelector(SELECT_SELECTOR)) {
        shouldCheckPlacement = true
      }

      if (node.matches(EVENT_VIEW_SELECTOR) || node.querySelector(EVENT_VIEW_SELECTOR)) {
        hasNewEventCards = true
      }
    }

    for (const node of Array.from(mutation.removedNodes)) {
      if (!(node instanceof Element)) continue

      if (containsOwnFeedFilterNode(node) || node.matches(SELECT_SELECTOR)) {
        shouldCheckPlacement = true
      }

      if (targetCard) {
        hasCardUpdates = true
        continue
      }

      if (node.matches(EVENT_VIEW_SELECTOR) || node.querySelector(EVENT_VIEW_SELECTOR)) {
        hasRemovedEventCards = true
      }

      if (node.querySelector(SELECT_SELECTOR)) {
        shouldCheckPlacement = true
      }
    }
  }

  return {
    hasNewEventCards,
    hasCardUpdates,
    hasRemovedEventCards,
    shouldCheckPlacement,
  }
}

export const isFeedContainerReadyForFilter = (
  container: HTMLElement | null,
): { ready: boolean; targetSelect: HTMLElement | null } => {
  if (!container) {
    return { ready: false, targetSelect: null }
  }

  const targetSelect = findTargetSelect(container)
  if (!targetSelect || !isEditsModeSelected(targetSelect)) {
    return { ready: false, targetSelect: null }
  }

  return { ready: true, targetSelect }
}
