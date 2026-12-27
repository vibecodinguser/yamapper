import { type CurrentUserIdentity, extractCardMetadata, isAuthorMine } from './card_metadata'
import { extractCardAction, extractCardStatus } from './card_status_detector'
import { FEED_HIDDEN_CLASS } from './constants'
import {
  calculateFeedActionsStats,
  calculateFeedStats,
  collectFeedFacetOptions,
  createDefaultFeedExtraFilters,
  type FeedActionId,
  type FeedActionsStats,
  type FeedEventItem,
  type FeedExtraFilters,
  type FeedFacetOption,
  type FeedFilterState,
  type FeedStats,
  type FeedStatusId,
  isCardVisibleByFilters,
  normalizeFeedExtraFilters,
} from './core'

export * from './card_status_detector'
export { FEED_HIDDEN_CLASS }

/**
 * Находит карточки событий в контейнере.
 */
export const findEventCards = (container: HTMLElement): HTMLElement[] => {
  const directCards = Array.from(container.querySelectorAll<HTMLElement>('.nk-event-view'))
  if (directCards.length > 0) {
    return directCards
  }

  return Array.from(container.querySelectorAll<HTMLElement>('[class*="event-view"]')).filter(
    (el) => !/[a-z0-9_-]+__/.test(el.className),
  )
}

type ApplyFeedFilterInput = {
  container: HTMLElement
  filter: FeedStatusId
}

export type CombinedFeedStats = {
  statusStats: FeedStats
  actionStats: FeedActionsStats
  authorOptions: FeedFacetOption[]
  categoryOptions: FeedFacetOption[]
  visibleCount: number
  totalCount: number
}

export type ApplyCombinedFeedFilterInput = {
  container: HTMLElement
  statusFilter?: FeedStatusId
  actionFilter?: FeedActionId
  extraFilters?: Partial<FeedExtraFilters>
  currentUser?: CurrentUserIdentity | null
}

const readExtraFilters = (input?: Partial<FeedExtraFilters>): FeedExtraFilters => {
  const merged = {
    ...createDefaultFeedExtraFilters(),
    ...(input ?? {}),
  }
  return normalizeFeedExtraFilters(merged)
}

const readEventItem = (
  card: HTMLElement,
  index: number,
  currentUser: CurrentUserIdentity | null | undefined,
): FeedEventItem => {
  const metadata = extractCardMetadata(card)
  return {
    id: card.id || `card-${index}`,
    status: extractCardStatus(card),
    action: extractCardAction(card),
    author: metadata.author.key,
    authorLabel: metadata.author.label,
    category: metadata.category.key,
    categoryLabel: metadata.category.label,
    objectId: metadata.objectId,
    objectTitle: metadata.objectTitle,
    isMine: isAuthorMine(metadata.author, currentUser ?? null),
  }
}

/**
 * Применяет все фильтры ленты (статус, действие, автор, категория, поиск,
 * «только не мои») к карточкам в DOM и считает счётчики.
 *
 * Ничего не перезапрашивает: работает поверх уже загруженных карточек.
 */
export const applyFeedFiltersToDom = ({
  container,
  statusFilter = 'all',
  actionFilter = 'all',
  extraFilters,
  currentUser,
}: ApplyCombinedFeedFilterInput): CombinedFeedStats => {
  const cards = findEventCards(container)
  const extra = readExtraFilters(extraFilters)
  const eventItems: FeedEventItem[] = cards.map((card, index) =>
    readEventItem(card, index, currentUser),
  )
  const filters: FeedFilterState = {
    status: statusFilter,
    action: actionFilter,
    ...extra,
  }

  let visibleCount = 0
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]
    const item = eventItems[i]
    if (!card || !item) continue

    const isVisible = isCardVisibleByFilters(item, filters)
    if (isVisible) {
      visibleCount += 1
      card.classList.remove(FEED_HIDDEN_CLASS)
    } else {
      card.classList.add(FEED_HIDDEN_CLASS)
    }
  }

  const matchesExtra = (item: FeedEventItem): boolean =>
    isCardVisibleByFilters(item, {
      ...filters,
      status: 'all',
      action: 'all',
    })

  // Счётчики статусов среди карточек, соответствующих действию и остальным фильтрам
  const itemsForStatusStats = eventItems.filter(
    (item) => matchesExtra(item) && (actionFilter === 'all' || item.action === actionFilter),
  )
  const statusStats = calculateFeedStats(itemsForStatusStats)

  // Счётчики действий среди карточек, соответствующих статусу и остальным фильтрам
  const itemsForActionStats = eventItems.filter((item) =>
    isCardVisibleByFilters(item, {
      ...filters,
      action: 'all',
    }),
  )
  const actionStats = calculateFeedActionsStats(itemsForActionStats)

  const authorOptions = collectFeedFacetOptions(eventItems, 'author', (item) =>
    isCardVisibleByFilters(item, { ...filters, author: 'all' }),
  )
  const categoryOptions = collectFeedFacetOptions(eventItems, 'category', (item) =>
    isCardVisibleByFilters(item, { ...filters, category: 'all' }),
  )

  return {
    statusStats,
    actionStats,
    authorOptions,
    categoryOptions,
    visibleCount,
    totalCount: eventItems.length,
  }
}

/**
 * Применяет комбинацию фильтра статуса и фильтра действия к карточкам в DOM и взаимно рассчитывает счетчики.
 */
export const applyCombinedFeedFilterToDom = (
  input: ApplyCombinedFeedFilterInput,
): CombinedFeedStats => applyFeedFiltersToDom(input)

/**
 * Применяет активный фильтр по статусу к карточкам в DOM и возвращает статистику статусов.
 */
export const applyFeedFilterToDom = ({ container, filter }: ApplyFeedFilterInput): FeedStats => {
  return applyFeedFiltersToDom({ container, statusFilter: filter, actionFilter: 'all' }).statusStats
}
