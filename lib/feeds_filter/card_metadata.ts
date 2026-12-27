import { FEED_UNKNOWN_KEY } from './core'

/** Автор правки, разобранный из карточки ленты. */
export interface CardAuthorMetadata {
  /** Стабильный ключ для фильтра и пресетов: `id:…`, `name:…` или `unknown`. */
  key: string
  /** Подпись из DOM или пустая строка, если автора нет. */
  label: string
  publicId: string
  normalizedName: string
}

/** Категория объекта из карточки ленты. */
export interface CardCategoryMetadata {
  key: string
  label: string
}

export interface CardMetadata {
  author: CardAuthorMetadata
  category: CardCategoryMetadata
  objectId: string
  objectTitle: string
}

export interface CurrentUserIdentity {
  key: string
  publicId: string
  normalizedName: string
}

const UNKNOWN_AUTHOR: CardAuthorMetadata = {
  key: FEED_UNKNOWN_KEY,
  label: '',
  publicId: '',
  normalizedName: '',
}

const UNKNOWN_CATEGORY: CardCategoryMetadata = {
  key: FEED_UNKNOWN_KEY,
  label: '',
}

const collapseWhitespace = (value: string): string => value.replace(/\s+/g, ' ').trim()

const readText = (element: Element | null | undefined): string =>
  collapseWhitespace(element?.textContent ?? '')

const normalizeName = (value: string): string => value.trim().toLowerCase()

const USER_SCOPES = [
  '.nk-event-view__user',
  '.nk-user-link-view',
  '.nk-user-name-view',
  '[class*="event-view__user"]',
  '[class*="user-name-view"]',
  '[class*="user-link"]',
  '[class*="author"]',
] as const

const USER_NAME_SELECTORS = [
  '.nk-user-name-view__name',
  '[class*="user-name-view__name"]',
  '.nk-user-name-view',
  '.nk-user-link-view',
  '.nk-event-view__user',
  '[class*="event-view__user"]',
] as const

const USER_ID_ATTRIBUTES = [
  'data-public-id',
  'data-user-id',
  'data-uid',
  'data-login',
  'data-author-id',
] as const

const readPublicIdFromElement = (element: Element | null): string => {
  if (!element) return ''
  for (const attribute of USER_ID_ATTRIBUTES) {
    const value = element.getAttribute(attribute)?.trim()
    if (value) return value
  }
  const link = element.closest('a[href]') ?? element.querySelector<HTMLAnchorElement>('a[href]')
  const href = link?.getAttribute('href') ?? ''
  if (!href) return ''
  const pathMatch = href.match(/(?:^|[/?&=])(?:users?|profile)\/([^/?#&]+)/i)
  if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1])
  try {
    const url = new URL(href, 'https://n.maps.yandex.ru')
    for (const key of ['user', 'userId', 'publicId', 'login', 'uid']) {
      const value = url.searchParams.get(key)?.trim()
      if (value) return value
    }
  } catch {
    // Некорректный href не должен ломать разбор карточки
  }
  return ''
}

const findUserScope = (card: HTMLElement): Element | null => {
  for (const selector of USER_SCOPES) {
    const element = card.querySelector(selector)
    if (element) return element
  }
  return null
}

/**
 * Извлекает автора правки. Если имени и идентификатора нет, возвращает
 * ключ `unknown`: такие карточки остаются в ленте и фильтруются отдельно.
 */
export const extractCardAuthor = (card: HTMLElement): CardAuthorMetadata => {
  const scope = findUserScope(card)
  let label = ''
  for (const selector of USER_NAME_SELECTORS) {
    const element = card.querySelector(selector)
    label = readText(element)
    if (label) break
  }
  if (!label && scope) {
    label = readText(scope)
  }

  const publicId = readPublicIdFromElement(scope) || readPublicIdFromElement(card)

  if (!label && !publicId) {
    return { ...UNKNOWN_AUTHOR }
  }

  if (!label) {
    return {
      key: `id:${publicId}`,
      label: publicId,
      publicId,
      normalizedName: '',
    }
  }

  const normalizedName = normalizeName(label)
  return {
    key: publicId ? `id:${publicId}` : `name:${normalizedName}`,
    label,
    publicId,
    normalizedName,
  }
}

const CATEGORY_LABELS: readonly [prefix: string, label: string][] = [
  ['urban-roadnet', 'Городские дороги'],
  ['road-marking', 'Дорожная разметка'],
  ['toll-road', 'Платные дороги'],
  ['vegetation', 'Растительность'],
  ['hydro', 'Водоёмы'],
  ['relief', 'Рельеф'],
  ['urban', 'Городская среда'],
  ['transport', 'Транспорт'],
  ['region', 'Регионы'],
  ['indoor', 'Indoor'],
  ['sport', 'Спорт'],
  ['addr', 'Адреса'],
  ['bld', 'Здания'],
  ['poi', 'POI'],
  ['cond', 'Условия'],
  ['aoi', 'Территории'],
  ['rd', 'Дороги'],
  ['ad', 'Реклама'],
]

const stripCategoryPrefix = (value: string): string =>
  value.replace(/^(?:category-|group-|nk-icon_id_)+/i, '')

const labelFromCategoryId = (raw: string): string => {
  const normalized = stripCategoryPrefix(raw).toLowerCase()
  for (const [prefix, label] of CATEGORY_LABELS) {
    if (
      normalized === prefix ||
      normalized.startsWith(`${prefix}-`) ||
      normalized.startsWith(`${prefix}_`)
    ) {
      return label
    }
  }
  return raw
}

const SKIPPED_ICON_PREFIXES = [
  'commit-',
  'moderator',
  'arrow-',
  'close',
  'refresh',
  'loader',
  'placeholder',
]

const readCategoryFromIcons = (card: HTMLElement): string => {
  const iconElements = card.querySelectorAll<HTMLElement>(
    '[class*="nk-icon_id_"], [class*="icon_id_category-"], [class*="icon_id_group-"]',
  )
  for (const icon of iconElements) {
    const classes = icon.classList
    for (let i = 0; i < classes.length; i++) {
      const token = classes[i]
      const match = token.match(/(?:^|-)icon_id_(.+)$/i)
      if (!match?.[1]) continue
      const remainder = match[1].trim()
      const lower = remainder.toLowerCase()
      if (!remainder) continue
      if (SKIPPED_ICON_PREFIXES.some((prefix) => lower.startsWith(prefix))) continue
      return lower
    }
  }
  return ''
}

const readCategoryFromAttributes = (card: HTMLElement): string => {
  const elements = [
    card,
    ...Array.from(
      card.querySelectorAll<HTMLElement>(
        '[data-category-id], [data-category], [data-object-category]',
      ),
    ),
  ]
  for (const element of elements) {
    const value =
      element.getAttribute('data-category-id') ||
      element.getAttribute('data-category') ||
      element.getAttribute('data-object-category') ||
      ''
    const trimmed = value.trim().toLowerCase()
    if (trimmed) return trimmed
  }
  return ''
}

const readCategoryLabelFromDom = (card: HTMLElement): string => {
  const labelSelectors = [
    '.nk-event-view__category',
    '[class*="event-view__category"]',
    '[class*="card__category"]',
    '[class*="category-name"]',
  ]
  for (const selector of labelSelectors) {
    const label = readText(card.querySelector(selector))
    if (label) return label
  }

  const icon = card.querySelector<HTMLElement>(
    '[class*="icon_id_"]:not([class*="commit-"]):not([class*="moderator"]):not([class*="placeholder"])',
  )
  const iconLabel = icon?.getAttribute('title') || icon?.getAttribute('aria-label') || ''
  return collapseWhitespace(iconLabel)
}

/**
 * Извлекает категорию объекта. Если категория скрыта или отсутствует,
 * возвращает `unknown`, не выбрасывая карточку.
 */
export const extractCardCategory = (card: HTMLElement): CardCategoryMetadata => {
  const key = readCategoryFromAttributes(card) || readCategoryFromIcons(card)
  if (!key) {
    return { ...UNKNOWN_CATEGORY }
  }
  const domLabel = readCategoryLabelFromDom(card)
  return {
    key,
    label: domLabel || labelFromCategoryId(key),
  }
}

const readObjectIdFromParams = (params: URLSearchParams): string => {
  for (const key of ['id', 'oid', 'objectId', 'object', 'object_id']) {
    const value = params.get(key)?.trim()
    if (value) return value
  }
  return ''
}

const readObjectIdFromHref = (href: string): string => {
  if (!href) return ''
  try {
    const url = new URL(href, 'https://n.maps.yandex.ru')
    const fromSearch = readObjectIdFromParams(url.searchParams)
    if (fromSearch) return fromSearch

    const pathMatch = url.pathname.match(/\/(?:objects?|geoobject)\/([^/?#]+)/i)
    if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1])

    // Маршруты редактора живут в hash: `#!/objects/555` или `#!?...`.
    const hash = url.hash.replace(/^#!?/, '')
    if (!hash) return ''
    const hashQueryStart = hash.indexOf('?')
    const hashPath = hashQueryStart === -1 ? hash : hash.slice(0, hashQueryStart)
    const hashQuery = hashQueryStart === -1 ? '' : hash.slice(hashQueryStart + 1)
    if (hashQuery) {
      const fromHash = readObjectIdFromParams(new URLSearchParams(hashQuery))
      if (fromHash) return fromHash
    }
    const hashMatch = hashPath.match(/^\/?(?:objects?|geoobject)\/([^/?#]+)/i)
    if (hashMatch?.[1]) return decodeURIComponent(hashMatch[1])
  } catch {
    // Некорректный href не должен ломать разбор карточки
  }
  return ''
}

/**
 * Извлекает id и название объекта из карточки. Название и id могут быть
 * пустыми — поиск по ним просто не совпадёт с такой карточкой.
 */
export const extractCardObject = (card: HTMLElement): { objectId: string; objectTitle: string } => {
  const titleElement =
    card.querySelector<HTMLElement>('.nk-event-view__title, [class*="event-view__title"]') ??
    card.querySelector<HTMLElement>('.nk-geoobject-preview-opener-view')

  let objectId = ''
  const idElements = [
    card,
    ...Array.from(
      card.querySelectorAll<HTMLElement>(
        '[data-object-id], .nk-event-view__title [data-id], .nk-geoobject-preview-opener-view[data-id]',
      ),
    ),
  ]
  for (const element of idElements) {
    const value = element.getAttribute('data-object-id') || element.getAttribute('data-id') || ''
    const trimmed = value.trim()
    if (trimmed) {
      objectId = trimmed
      break
    }
  }
  if (!objectId) {
    const links = [
      titleElement?.querySelector<HTMLAnchorElement>('a[href]'),
      titleElement?.closest<HTMLAnchorElement>('a[href]'),
      card.querySelector<HTMLAnchorElement>('.nk-event-view__title a[href]'),
    ].filter((link): link is HTMLAnchorElement => Boolean(link))
    for (const link of links) {
      objectId = readObjectIdFromHref(link.getAttribute('href') ?? '')
      if (objectId) break
    }
  }

  const objectTitle =
    readText(titleElement?.querySelector('a')) ||
    readText(titleElement) ||
    readText(card.querySelector('.nk-geoobject-preview-opener-view'))

  return { objectId, objectTitle }
}

export const extractCardMetadata = (card: HTMLElement): CardMetadata => ({
  author: extractCardAuthor(card),
  category: extractCardCategory(card),
  ...extractCardObject(card),
})

/**
 * Исключаем только карточки ленты: в них имя автора правки, а не текущий
 * пользователь. Панель ленты целиком исключать нельзя — профиль может
 * находиться в её шапке.
 */
const FEED_CARD_SCOPE_SELECTOR = '.nk-event-view, [class*="event-view__user"]'

const isInsideFeed = (element: Element): boolean =>
  Boolean(element.closest(FEED_CARD_SCOPE_SELECTOR))

const readCurrentUserCandidate = (element: Element): CurrentUserIdentity | null => {
  const nameElement = element.matches('.nk-user-name-view__name, [class*="user-name-view__name"]')
    ? element
    : element.querySelector<HTMLElement>(
        '.nk-user-name-view__name, [class*="user-name-view__name"], [class*="user-name"]',
      )
  const name = readText(nameElement) || readText(element)
  const publicId = readPublicIdFromElement(element)
  if (!name && !publicId) return null
  const normalizedName = normalizeName(name)
  return {
    key: publicId ? `id:${publicId}` : `name:${normalizedName}`,
    publicId,
    normalizedName,
  }
}

const USER_BAR_SELECTORS = [
  '.nk-user-bar-view .nk-user-name-view',
  '[class*="user-bar"] .nk-user-name-view',
  '[class*="user-bar"] [class*="user-name"]',
  '[class*="user-bar"] a[href*="/user"]',
  'header .nk-user-name-view',
  '.nk-header-view .nk-user-name-view',
] as const

/**
 * Определяет текущего пользователя по разметке страницы.
 *
 * Профиль в шапке редактора не участвует в ленте, поэтому сначала ищем в
 * панели пользователя, а затем — среди имён вне карточек и ленты. Если
 * имя найти не удалось, возвращает `null`: фильтр «только не мои» тогда
 * ничего не скрывает.
 */
export const readCurrentUserIdentity = (
  root: ParentNode = document,
): CurrentUserIdentity | null => {
  for (const selector of USER_BAR_SELECTORS) {
    const elements = root.querySelectorAll(selector)
    for (const element of elements) {
      if (isInsideFeed(element)) continue
      const identity = readCurrentUserCandidate(element)
      if (identity) return identity
    }
  }

  const fallbackSelectors = [
    '.nk-user-name-view__name',
    '[class*="user-name-view__name"]',
    '.nk-user-link-view',
    '[class*="user-link"]',
  ]
  for (const selector of fallbackSelectors) {
    const elements = root.querySelectorAll(selector)
    for (const element of elements) {
      if (isInsideFeed(element)) continue
      const identity = readCurrentUserCandidate(element)
      if (identity) return identity
    }
  }
  return null
}

/** Проверяет, принадлежит ли правка текущему пользователю. */
export const isAuthorMine = (
  author: CardAuthorMetadata,
  currentUser: CurrentUserIdentity | null,
): boolean => {
  if (!currentUser) return false
  if (author.publicId && currentUser.publicId) {
    return author.publicId === currentUser.publicId
  }
  if (author.normalizedName && currentUser.normalizedName) {
    return author.normalizedName === currentUser.normalizedName
  }
  return false
}
