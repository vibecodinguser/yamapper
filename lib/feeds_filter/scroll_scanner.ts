import { findEventCards } from './page_adapter'

/**
 * Поиск скроллируемых контейнеров и программная прокрутка для ленты правок.
 */

const isKnownScrollable = (el: HTMLElement): boolean =>
  el.classList.contains('nk-scrollable') || el.classList.contains('nk-scrollable__content')

const getOverflowY = (el: HTMLElement): string | undefined => {
  if (typeof window === 'undefined') {
    return undefined
  }
  return window.getComputedStyle(el).overflowY
}

/**
 * Находит все потенциально скроллируемые контейнеры для ленты событий.
 */
export const getAllScrollableContainers = (
  feedContainer: HTMLElement,
  knownCards?: HTMLElement[],
): HTMLElement[] => {
  const containers = new Set<HTMLElement>()

  // 1. Сам feedContainer и все его предки
  let current: HTMLElement | null = feedContainer
  while (current && current !== document.documentElement) {
    containers.add(current)
    current = current.parentElement
  }

  // 2. Внутренние элементы со скроллом
  feedContainer
    .querySelectorAll<HTMLElement>(
      '.nk-scrollable, .nk-scrollable__content, [class*="scrollable"], .nk-list, .nk-sidebar-view__body',
    )
    .forEach((el) => {
      containers.add(el)
    })

  // 3. Родители карточек
  const cards = knownCards ?? findEventCards(feedContainer)
  const lastCard = cards.length > 0 ? cards[cards.length - 1] : null
  if (lastCard?.parentElement) {
    containers.add(lastCard.parentElement)
    if (lastCard.parentElement.parentElement) {
      containers.add(lastCard.parentElement.parentElement)
    }
  }

  // Фильтруем элементы, которые могут скроллиться. Для заведомо скроллируемых
  // БЭМ-элементов не читаем computed style: это дорогая операция на кадр.
  const scrollable: HTMLElement[] = []
  for (const el of containers) {
    if (isKnownScrollable(el)) {
      scrollable.push(el)
      continue
    }

    const overflowY = getOverflowY(el)
    if (overflowY === 'auto' || overflowY === 'scroll' || el.scrollHeight > el.clientHeight) {
      scrollable.push(el)
    }
  }

  if (scrollable.length === 0) {
    scrollable.push(feedContainer)
  }

  return scrollable
}

/**
 * Находит основной скроллируемый контейнер для ленты событий.
 */
export const findFeedScrollableContainer = (feedContainer: HTMLElement): HTMLElement => {
  // 1. Ищем элемент с явным scrollHeight > clientHeight и overflow auto/scroll
  const all = getAllScrollableContainers(feedContainer)
  const activeScroll = all.find((el) => {
    if (el.scrollHeight <= el.clientHeight) {
      return false
    }
    const overflowY = getOverflowY(el)
    return overflowY === 'auto' || overflowY === 'scroll'
  })
  if (activeScroll) {
    return activeScroll
  }

  // 2. Ищем внутренний .nk-scrollable или .nk-scrollable__content
  const scrollChild = feedContainer.querySelector<HTMLElement>(
    '.nk-scrollable, .nk-scrollable__content, [class*="scrollable"]',
  )
  if (scrollChild) {
    return scrollChild
  }

  return feedContainer
}

/**
 * Ищет кнопку дозагрузки («Показать ещё» / «Загрузить ещё») в ленте.
 */
const findMoreButton = (feedContainer: HTMLElement): HTMLElement | null => {
  const moreButton = feedContainer.querySelector<HTMLElement>(
    'button.nk-button, .nk-user-feeds-view__more, [class*="more-button"], [class*="load-more"]',
  )
  if (!moreButton) return null
  if (!/ещ[её]|дальше|больше|load\s*more/i.test(moreButton.textContent || '')) return null
  return moreButton
}

export interface FeedScrollPreparation {
  cards: HTMLElement[]
  targets: HTMLElement[]
  moreButton: HTMLElement | null
}

/**
 * Собирает карточки, скролл-контейнеры и кнопку дозагрузки за один обход.
 *
 * За шаг подгрузки эти данные нужны и для проверки цели, и для прокрутки;
 * повторный обход всего документа на каждом вызове даёт лишние layout-чтения.
 */
export const prepareFeedScroll = (
  feedContainer: HTMLElement,
  knownCards?: HTMLElement[],
): FeedScrollPreparation => {
  const cards = knownCards ?? findEventCards(feedContainer)
  return {
    cards,
    targets: getAllScrollableContainers(feedContainer, cards),
    moreButton: findMoreButton(feedContainer),
  }
}

/**
 * Есть ли чем запустить дозагрузку: кнопка «Показать ещё» или переполненный скролл-контейнер.
 *
 * Если карточки скрыты фильтром, контейнер может перестать переполняться — тогда
 * прокрутка ничего не даст и нужно временно раскрыть карточки.
 */
export const hasFeedScrollTarget = (
  feedContainer: HTMLElement,
  prepared?: FeedScrollPreparation,
): boolean => {
  const { targets, moreButton } = prepared ?? prepareFeedScroll(feedContainer)
  if (moreButton) {
    return true
  }

  return targets.some((target) => target.scrollHeight - target.clientHeight > 0)
}

/**
 * Программно триггерит дозагрузку следующей порции событий ленты через прокрутку.
 */
export const triggerFeedScrollLoad = (
  feedContainer: HTMLElement,
  prepared?: FeedScrollPreparation,
): void => {
  const { cards, targets, moreButton } = prepared ?? prepareFeedScroll(feedContainer)

  // 1. Нативный скролл последней карточки в видимую зону
  if (cards.length > 0) {
    const lastCard = cards[cards.length - 1]
    try {
      if (typeof lastCard.scrollIntoView === 'function') {
        lastCard.scrollIntoView({ behavior: 'auto', block: 'end' })
      }
    } catch {
      // Игнорируем в средах без нативного scrollIntoView
    }
  }

  // 2. Прокрутка всех найденных скролл-контейнеров
  for (const target of targets) {
    const maxScroll = Math.max(0, target.scrollHeight - target.clientHeight)
    if (maxScroll > 0) {
      target.scrollTop = Math.max(0, maxScroll - 30)
      target.dispatchEvent(new Event('scroll', { bubbles: true }))
      target.scrollTop = maxScroll
      target.dispatchEvent(new Event('scroll', { bubbles: true }))
    } else {
      target.scrollTop = target.scrollHeight
      target.dispatchEvent(new Event('scroll', { bubbles: true }))
    }

    try {
      if (typeof WheelEvent !== 'undefined') {
        const wheelEvt = new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaY: 600,
        })
        target.dispatchEvent(wheelEvt)
      }
    } catch {
      // Игнорируем в средах без WheelEvent
    }
  }

  // 3. Клик по кнопке "Показать еще" / "Загрузить еще" (если есть)
  moreButton?.click()

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('scroll'))
  }
}
