import {
  FEEDS_ACTION_FILTER_POPUP_ID,
  FEEDS_ACTION_FILTER_SELECT_ID,
  FEEDS_FILTER_POPUP_ID,
  FEEDS_FILTER_SELECT_ID,
} from './constants'

/**
 * Селектор всех DOM-узлов, которые создаёт расширение для фильтров ленты.
 *
 * Нужен, чтобы наблюдатели за DOM не реагировали на собственные вставки,
 * обновления счётчиков и попапы: иначе фильтр сам провоцирует лишние обходы
 * документа и перемонтирование.
 */
const OWN_FEED_FILTER_SELECTOR = [
  `#${FEEDS_FILTER_SELECT_ID}`,
  `#${FEEDS_FILTER_POPUP_ID}`,
  `#${FEEDS_ACTION_FILTER_SELECT_ID}`,
  `#${FEEDS_ACTION_FILTER_POPUP_ID}`,
  '.nmap-feeds-status-select',
  '.nmap-feeds-status-popup',
  '.nmap-feeds-action-select',
  '.nmap-feeds-action-popup',
].join(', ')

const getElement = (node: Node | null | undefined): Element | null => {
  if (!node) return null
  if (typeof Element !== 'undefined' && node instanceof Element) return node
  return node.parentElement ?? null
}

/** Проверяет, относится ли узел (или его предок) к DOM фильтров расширения. */
export const isOwnFeedFilterNode = (node: Node | null | undefined): boolean => {
  const element = getElement(node)
  if (!element) return false
  return Boolean(element.closest(OWN_FEED_FILTER_SELECTOR))
}

/** Проверяет, содержит ли узел собственные контролы фильтров расширения. */
export const containsOwnFeedFilterNode = (node: Node | null | undefined): boolean => {
  const element = getElement(node)
  if (!element) return false
  if (element.matches(OWN_FEED_FILTER_SELECTOR)) return true
  return Boolean(element.querySelector(OWN_FEED_FILTER_SELECTOR))
}
