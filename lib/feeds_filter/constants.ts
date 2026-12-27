import type { MessageKey } from '@/lib/i18n'
import { COMMIT_STATE_ICONS } from '@/lib/nmaps_commit_state_icons'
import type { FeedActionId, FeedStatusId } from './core'

interface StatusFilterOption {
  readonly id: FeedStatusId
  readonly labelKey: MessageKey
  readonly iconClass?: string
  readonly svgMarkup?: string
  readonly colorClass?: string
}

interface ActionFilterOption {
  readonly id: FeedActionId
  readonly labelKey: MessageKey
  readonly colorClass?: string
}

export const FEEDS_FILTER_SELECT_ID = 'yamapper-feeds-filter-select'
export const FEEDS_FILTER_POPUP_ID = 'yamapper-feeds-filter-popup'
export const FEEDS_ACTION_FILTER_SELECT_ID = 'yamapper-feeds-action-filter-select'
export const FEEDS_ACTION_FILTER_POPUP_ID = 'yamapper-feeds-action-filter-popup'
export const FEEDS_FILTER_STYLES_ID = 'yamapper-feeds-filter-styles'
export const FEED_HIDDEN_CLASS = 'yamapper-feed-event-hidden'

export const HISTORY_PERIOD_OPTIONS = [1, 3, 7] as const
export const ACTION_FILTER_OPTIONS: readonly ActionFilterOption[] = [
  { id: 'all', labelKey: 'feedsFilter.allActions' },
  { id: 'delete', labelKey: 'feedsFilter.actionDelete', colorClass: 'nk-badge_color_red' },
  { id: 'edit', labelKey: 'feedsFilter.actionEdit' },
  { id: 'create', labelKey: 'feedsFilter.actionCreate', colorClass: 'nk-badge_color_green' },
]

export const STATUS_FILTER_OPTIONS: readonly StatusFilterOption[] = [
  { id: 'all', labelKey: 'feedsFilter.allStatuses' },
  {
    id: 'published',
    labelKey: 'feedsFilter.statusPublished',
    iconClass: COMMIT_STATE_ICONS.published.className,
    svgMarkup: COMMIT_STATE_ICONS.published.svgMarkup,
    colorClass: 'nk-badge_color_green',
  },
  {
    id: 'green',
    labelKey: 'feedsFilter.statusGreen',
    iconClass: COMMIT_STATE_ICONS.green.className,
    svgMarkup: COMMIT_STATE_ICONS.green.svgMarkup,
    colorClass: 'nk-badge_color_green',
  },
  {
    id: 'yellow',
    labelKey: 'feedsFilter.statusYellow',
    iconClass: COMMIT_STATE_ICONS.yellow.className,
    svgMarkup: COMMIT_STATE_ICONS.yellow.svgMarkup,
    colorClass: 'nk-badge_color_yellow',
  },
  {
    id: 'red',
    labelKey: 'feedsFilter.statusRed',
    iconClass: COMMIT_STATE_ICONS.red.className,
    svgMarkup: COMMIT_STATE_ICONS.red.svgMarkup,
    colorClass: 'nk-badge_color_red',
  },
]
