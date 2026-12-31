export type FeedStatusId = 'all' | 'published' | 'green' | 'yellow' | 'red'
export type FeedItemStatus = FeedStatusId | 'other'

export type FeedActionId = 'all' | 'delete' | 'edit' | 'create'
type FeedItemAction = 'delete' | 'edit' | 'create'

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

export interface FeedEventItem {
  id: string
  status: FeedItemStatus
  action?: FeedItemAction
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
