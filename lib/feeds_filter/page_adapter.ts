import { extractCardStatusAndAction } from './card_status_detector'
import { FEED_HIDDEN_CLASS } from './constants'
import {
  type FeedActionId,
  type FeedActionsStats,
  type FeedEventItem,
  type FeedStats,
  type FeedStatusId,
  isCardVisibleByCombinedFilter,
} from './core'

export * from './card_status_detector'
export { FEED_HIDDEN_CLASS }

/**
 * Проверяет, является ли элемент карточкой события, а не её БЭМ-потомком.
 */
export const isEventCardElement = (element: Element): boolean => {
  if (element.matches('.nk-event-view')) {
    return true
  }
  const className = typeof element.className === 'string' ? element.className : ''
  return className.includes('event-view') && !/[a-z0-9_-]+__/.test(className)
}

/**
 * Находит карточки событий в контейнере.
 */
export const findEventCards = (container: HTMLElement): HTMLElement[] => {
  const directCards = Array.from(container.querySelectorAll<HTMLElement>('.nk-event-view'))
  if (directCards.length > 0) {
    return directCards
  }

  return Array.from(container.querySelectorAll<HTMLElement>('[class*="event-view"]')).filter(
    (element) => isEventCardElement(element),
  )
}

type ApplyFeedFilterInput = {
  container: HTMLElement
  filter: FeedStatusId
}

type CombinedFeedStats = {
  statusStats: FeedStats
  actionStats: FeedActionsStats
}

type ApplyCombinedFeedFilterInput = {
  container: HTMLElement
  statusFilter?: FeedStatusId
  actionFilter?: FeedActionId
}

const createEmptyStatusStats = (): FeedStats => ({
  total: 0,
  published: 0,
  green: 0,
  yellow: 0,
  red: 0,
})

const createEmptyActionStats = (): FeedActionsStats => ({
  total: 0,
  delete: 0,
  edit: 0,
  create: 0,
})

/**
 * Применяет комбинацию фильтра статуса и фильтра действия к карточкам в DOM и взаимно рассчитывает счетчики.
 *
 * Статус, действие, видимость и оба набора счётчиков считаются за один проход по карточкам.
 */
export const applyCombinedFeedFilterToDom = ({
  container,
  statusFilter = 'all',
  actionFilter = 'all',
}: ApplyCombinedFeedFilterInput): CombinedFeedStats => {
  const cards = findEventCards(container)
  const statusStats = createEmptyStatusStats()
  const actionStats = createEmptyActionStats()

  for (const card of cards) {
    const item: FeedEventItem = {
      id: card.id || `card-${card}`,
      ...extractCardStatusAndAction(card),
    }

    const isVisible = isCardVisibleByCombinedFilter(item, statusFilter, actionFilter)
    const isHidden = card.classList.contains(FEED_HIDDEN_CLASS)
    if (isVisible && isHidden) {
      card.classList.remove(FEED_HIDDEN_CLASS)
    } else if (!isVisible && !isHidden) {
      card.classList.add(FEED_HIDDEN_CLASS)
    }

    if (actionFilter === 'all' || item.action === actionFilter) {
      statusStats.total += 1
      if (item.status === 'published') statusStats.published += 1
      else if (item.status === 'green') statusStats.green += 1
      else if (item.status === 'yellow') statusStats.yellow += 1
      else if (item.status === 'red') statusStats.red += 1
    }

    if (statusFilter === 'all' || item.status === statusFilter) {
      actionStats.total += 1
      if (item.action === 'delete') actionStats.delete += 1
      else if (item.action === 'create') actionStats.create += 1
      else if (item.action === 'edit') actionStats.edit += 1
    }
  }

  return { statusStats, actionStats }
}

/**
 * Применяет активный фильтр по статусу к карточкам в DOM и возвращает статистику статусов.
 */
export const applyFeedFilterToDom = ({ container, filter }: ApplyFeedFilterInput): FeedStats => {
  return applyCombinedFeedFilterToDom({ container, statusFilter: filter, actionFilter: 'all' })
    .statusStats
}
