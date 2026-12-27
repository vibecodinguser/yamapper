import { getCommitStateStatus } from './commit_state_parser'
import type { FeedItemStatus, FeedStatusId } from './core'

export * from './commit_state_parser'

const STATUS_BADGE_SELECTOR =
  '.nk-event-view__badge, .nk-badge, [class*="badge"], [class*="color_"]'
const ACTION_BADGE_SELECTOR = '.nk-event-view__badge, .nk-badge, [class*="badge"]'

/** Находит бейдж статуса с учётом того, что сам элемент карточки может иметь класс бейджа. */
const findStatusBadge = (card: HTMLElement): HTMLElement | null => {
  if (card.matches(STATUS_BADGE_SELECTOR)) {
    return card
  }
  return card.querySelector<HTMLElement>(STATUS_BADGE_SELECTOR)
}

const normalizeBadgeText = (value: string | null | undefined): string =>
  (value || '').toLowerCase().replace(/ё/g, 'е').trim()

const readStatusFromBadge = (
  card: HTMLElement,
  badge: HTMLElement | null,
): FeedStatusId | 'other' => {
  if (!badge) {
    const cardClass = card.className || ''
    if (cardClass.includes('yellow') || cardClass.includes('orange')) return 'yellow'
    if (cardClass.includes('green')) return 'green'
    if (cardClass.includes('red')) return 'red'
    return 'other'
  }

  const className = `${card.className} ${badge.className || ''}`.toLowerCase()
  const text = normalizeBadgeText(badge.textContent)

  // Проверка по цвету бейджа БЭМ
  if (className.includes('nk-badge_color_green') || className.includes('color_green')) {
    return 'green'
  }
  if (
    className.includes('nk-badge_color_yellow') ||
    className.includes('nk-badge_color_orange') ||
    className.includes('color_yellow') ||
    className.includes('color_orange')
  ) {
    return 'yellow'
  }
  if (className.includes('nk-badge_color_red') || className.includes('color_red')) {
    return 'red'
  }

  // Резервная проверка по тексту статуса
  if (/(опубликован|published)/i.test(text)) {
    return 'published'
  }
  if (/(принят|одобрен|согласован|approved|accepted)/i.test(text)) {
    return 'green'
  }
  if (/(проверк|модерац|ожида|pending|review)/i.test(text)) {
    return 'yellow'
  }
  if (/(отклон|отказ|исправлен|rejected|declined)/i.test(text)) {
    return 'red'
  }

  return 'other'
}

const readActionFromBadge = (badge: HTMLElement | null): 'delete' | 'edit' | 'create' => {
  if (!badge) {
    return 'edit'
  }

  const badgeClass = (badge.className || '').toLowerCase()
  const text = normalizeBadgeText(badge.textContent)
  const isRed =
    badgeClass.includes('nk-badge_color_red') ||
    badgeClass.includes('color_red') ||
    badgeClass.includes('badge_color_red')
  const isGreen =
    badgeClass.includes('nk-badge_color_green') ||
    badgeClass.includes('color_green') ||
    badgeClass.includes('badge_color_green')

  if ((isRed && /(^|\s)удал/.test(text)) || text === 'deleted' || text === 'delete') {
    return 'delete'
  }

  if ((isGreen && /(^|\s)созд/.test(text)) || text === 'created' || text === 'create') {
    return 'create'
  }

  return 'edit'
}

/**
 * Определяет статус правки по состоянию коммита или бейджу nk-event-view__badge.
 */
export const getEventCardStatus = (card: HTMLElement): FeedStatusId | 'other' => {
  // 1. Приоритетный поиск по состоянию коммита
  const commitStatus = getCommitStateStatus(card)
  if (commitStatus) {
    return commitStatus
  }

  // 2. Резервный поиск по бейджу или цветовым классам потомков
  return readStatusFromBadge(card, findStatusBadge(card))
}

/**
 * Извлекает статус коммита или бейджа из карточки события Народной карты.
 */
export const extractCardStatus = (card: HTMLElement): FeedItemStatus => {
  return getEventCardStatus(card)
}

/**
 * Определяет действие карточки (удаления, редактирование, создание) по бейджу nk-event-view__badge.
 */
export const getEventCardAction = (card: HTMLElement): 'delete' | 'edit' | 'create' => {
  return readActionFromBadge(card.querySelector<HTMLElement>(ACTION_BADGE_SELECTOR))
}

/**
 * Извлекает действие над объектом из карточки события.
 */
export const extractCardAction = (card: HTMLElement): 'delete' | 'edit' | 'create' => {
  return getEventCardAction(card)
}

/**
 * Извлекает статус и действие за один разбор карточки: бейдж ищется один раз,
 * а не отдельно для статуса и действия.
 */
export const extractCardStatusAndAction = (
  card: HTMLElement,
): { status: FeedItemStatus; action: 'delete' | 'edit' | 'create' } => {
  const commitStatus = getCommitStateStatus(card)
  if (commitStatus) {
    const actionBadge = card.querySelector<HTMLElement>(ACTION_BADGE_SELECTOR)
    return {
      status: commitStatus,
      action: readActionFromBadge(actionBadge),
    }
  }

  const statusBadge = findStatusBadge(card)
  const status = readStatusFromBadge(card, statusBadge)

  // Бейдж статуса можно переиспользовать, если он подходит под селектор действия
  // и не является самой карточкой (getEventCardAction ищет только потомков).
  const actionBadge =
    statusBadge && statusBadge !== card && statusBadge.matches(ACTION_BADGE_SELECTOR)
      ? statusBadge
      : card.querySelector<HTMLElement>(ACTION_BADGE_SELECTOR)

  return {
    status,
    action: readActionFromBadge(actionBadge),
  }
}
