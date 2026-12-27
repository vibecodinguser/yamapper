export type FeedStatusId = 'all' | 'published' | 'green' | 'yellow' | 'red'
export type FeedItemStatus = FeedStatusId | 'other'

export type FeedActionId = 'all' | 'delete' | 'edit' | 'create'
export type FeedItemAction = 'delete' | 'edit' | 'create'

export const FEED_STATUS_IDS: readonly FeedStatusId[] = [
  'all',
  'published',
  'green',
  'yellow',
  'red',
]
export const FEED_ACTION_IDS: readonly FeedActionId[] = ['all', 'delete', 'edit', 'create']
export const FEED_ALL_FILTER = 'all'
export const FEED_UNKNOWN_KEY = 'unknown'

export interface FeedExtraFilters {
  author: string
  category: string
  query: string
  onlyNotMine: boolean
}

export interface FeedFilterState extends FeedExtraFilters {
  status: FeedStatusId
  action: FeedActionId
}

export const createDefaultFeedExtraFilters = (): FeedExtraFilters => ({
  author: FEED_ALL_FILTER,
  category: FEED_ALL_FILTER,
  query: '',
  onlyNotMine: false,
})

export const createDefaultFeedFilterState = (): FeedFilterState => ({
  status: 'all',
  action: 'all',
  ...createDefaultFeedExtraFilters(),
})

export interface FeedStats {
  total: number
  published: number
  green: number
  yellow: number
  red: number
}

export interface FeedActionsStats {
  total: number
  delete: number
  edit: number
  create: number
}

export interface FeedFacetOption {
  key: string
  label: string
  count: number
}

export interface FeedEventItem {
  id: string
  status: FeedItemStatus
  action?: FeedItemAction
  author?: string
  authorLabel?: string
  category?: string
  categoryLabel?: string
  objectId?: string
  objectTitle?: string
  isMine?: boolean
}

type FilterFeedEventsInput = {
  events: readonly FeedEventItem[]
  filter: FeedStatusId
}

const normalizeQuery = (query: string): string => query.trim().toLowerCase()

const isStatusId = (value: unknown): value is FeedStatusId =>
  typeof value === 'string' && (FEED_STATUS_IDS as readonly string[]).includes(value)

const isActionId = (value: unknown): value is FeedActionId =>
  typeof value === 'string' && (FEED_ACTION_IDS as readonly string[]).includes(value)

/**
 * Приводит произвольное состояние (например, из хранилища пресетов) к
 * допустимым значениям фильтров. Неизвестные поля не роняют разбор.
 */
export const normalizeFeedFilterState = (input: unknown): FeedFilterState => {
  const source =
    input !== null && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  return {
    status: isStatusId(source.status) ? source.status : 'all',
    action: isActionId(source.action) ? source.action : 'all',
    author: typeof source.author === 'string' && source.author ? source.author : FEED_ALL_FILTER,
    category:
      typeof source.category === 'string' && source.category ? source.category : FEED_ALL_FILTER,
    query: typeof source.query === 'string' ? source.query : '',
    onlyNotMine: source.onlyNotMine === true,
  }
}

export const normalizeFeedExtraFilters = (input: unknown): FeedExtraFilters => {
  const state = normalizeFeedFilterState(input)
  return {
    author: state.author,
    category: state.category,
    query: state.query,
    onlyNotMine: state.onlyNotMine,
  }
}

/**
 * Вычисляет статистику по статусам правок (чистая функция).
 */
export const calculateFeedStats = (events: readonly FeedEventItem[]): FeedStats => {
  const stats: FeedStats = {
    total: events.length,
    published: 0,
    green: 0,
    yellow: 0,
    red: 0,
  }

  for (const event of events) {
    if (event.status === 'published') {
      stats.published += 1
    } else if (event.status === 'green') {
      stats.green += 1
    } else if (event.status === 'yellow') {
      stats.yellow += 1
    } else if (event.status === 'red') {
      stats.red += 1
    }
  }

  return stats
}

/**
 * Вычисляет статистику по действиям правок (чистая функция).
 */
export const calculateFeedActionsStats = (events: readonly FeedEventItem[]): FeedActionsStats => {
  const stats: FeedActionsStats = {
    total: events.length,
    delete: 0,
    edit: 0,
    create: 0,
  }

  for (const event of events) {
    if (event.action === 'delete') {
      stats.delete += 1
    } else if (event.action === 'create') {
      stats.create += 1
    } else if (event.action === 'edit') {
      stats.edit += 1
    }
  }

  return stats
}

const matchesQuery = (item: FeedEventItem, query: string): boolean => {
  if (!query) return true
  const fields = [item.id, item.objectId, item.objectTitle]
  return fields.some((field) => typeof field === 'string' && field.toLowerCase().includes(query))
}

/**
 * Проверяет видимость карточки по всем выбранным фильтрам (логическое И).
 *
 * Неизвестные автор и категория хранятся под ключом `unknown`, поэтому
 * карточки без имени автора или скрытой категории не выпадают из ленты.
 */
export const isCardVisibleByFilters = (
  item: Pick<
    FeedEventItem,
    'id' | 'status' | 'action' | 'author' | 'category' | 'objectId' | 'objectTitle' | 'isMine'
  >,
  filters: FeedFilterState,
): boolean => {
  const statusMatches = filters.status === 'all' || item.status === filters.status
  if (!statusMatches) return false

  const actionMatches = filters.action === 'all' || item.action === filters.action
  if (!actionMatches) return false

  if (filters.author !== 'all' && (item.author || FEED_UNKNOWN_KEY) !== filters.author) {
    return false
  }

  if (filters.category !== 'all' && (item.category || FEED_UNKNOWN_KEY) !== filters.category) {
    return false
  }

  if (filters.onlyNotMine && item.isMine === true) {
    return false
  }

  return matchesQuery(item, normalizeQuery(filters.query))
}

/**
 * Проверяет видимость карточки по пересечению фильтров статуса и действия (Логическое И).
 */
export const isCardVisibleByCombinedFilter = (
  item: { status: FeedItemStatus; action?: FeedItemAction },
  statusFilter: FeedStatusId,
  actionFilter: FeedActionId,
): boolean => {
  const statusMatches = statusFilter === 'all' || item.status === statusFilter
  const actionMatches = actionFilter === 'all' || item.action === actionFilter
  return statusMatches && actionMatches
}

/**
 * Собирает счётчики по значениям признака (автор или категория).
 *
 * `isCounted` позволяет считать карточки с учётом остальных активных фильтров:
 * выбранный автор должен показывать против него то же число, что и в ленте.
 */
export const collectFeedFacetOptions = (
  events: readonly FeedEventItem[],
  kind: 'author' | 'category',
  isCounted: (event: FeedEventItem) => boolean = () => true,
): FeedFacetOption[] => {
  const labels = new Map<string, string>()
  const counts = new Map<string, number>()

  for (const event of events) {
    const rawKey =
      kind === 'author' ? event.author || FEED_UNKNOWN_KEY : event.category || FEED_UNKNOWN_KEY
    const rawLabel = kind === 'author' ? event.authorLabel : event.categoryLabel
    const key = rawKey === FEED_ALL_FILTER ? FEED_UNKNOWN_KEY : rawKey
    const label = typeof rawLabel === 'string' ? rawLabel.trim() : ''
    if (label && !labels.has(key)) {
      labels.set(key, label)
    }
    counts.set(key, (counts.get(key) ?? 0) + (isCounted(event) ? 1 : 0))
  }

  return [...counts.entries()]
    .map(([key, count]) => ({ key, label: labels.get(key) ?? '', count }))
    .sort((left, right) => {
      if (left.key === FEED_UNKNOWN_KEY) return 1
      if (right.key === FEED_UNKNOWN_KEY) return -1
      const leftLabel = left.label || left.key
      const rightLabel = right.label || right.key
      return leftLabel.localeCompare(rightLabel, 'ru')
    })
}

/**
 * Фильтрует события по выбранному статусу (чистая функция).
 */
export const filterFeedEvents = ({ events, filter }: FilterFeedEventsInput): FeedEventItem[] => {
  if (filter === 'all') {
    return [...events]
  }

  return events.filter((event) => event.status === filter)
}
