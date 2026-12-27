// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  applyCombinedFeedFilterToDom,
  applyFeedFilterToDom,
  extractCardStatus,
  FEED_HIDDEN_CLASS,
  findEventCards,
} from '@/lib/feeds_filter/page_adapter'

describe('FeedsFilter Page Adapter (TDD slice: DOM operations)', () => {
  it('извлекает статус из элемента карточки с классами коммита', () => {
    const cardPublished = document.createElement('div')
    cardPublished.className = 'nk-event-view nk-commit-state-view nk-icon_id_commit-published'
    expect(extractCardStatus(cardPublished)).toBe('published')

    const cardPending = document.createElement('div')
    cardPending.className = 'nk-event-view'
    const child = document.createElement('span')
    child.className = 'nk-badge_color_yellow'
    cardPending.appendChild(child)
    expect(extractCardStatus(cardPending)).toBe('yellow')
  })

  it('находит карточки событий в контейнере и скрывает неподходящие под фильтр', () => {
    const container = document.createElement('div')

    const card1 = document.createElement('div')
    card1.className = 'nk-event-view nk-icon_id_commit-published'
    card1.textContent = 'Event 1'

    const card2 = document.createElement('div')
    card2.className = 'nk-event-view nk-badge_color_yellow'
    card2.textContent = 'Event 2'

    container.appendChild(card1)
    container.appendChild(card2)

    const cards = findEventCards(container)
    expect(cards).toHaveLength(2)

    const stats = applyFeedFilterToDom({
      container,
      filter: 'published',
    })

    expect(stats.total).toBe(2)
    expect(stats.published).toBe(1)
    expect(card1.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(card2.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
  })

  it('applyCombinedFeedFilterToDom скрывает карточки по логическому И и пересчитывает взаимные счетчики', () => {
    const container = document.createElement('div')

    // card1: green, create
    const card1 = document.createElement('div')
    card1.className = 'nk-event-view nk-icon_id_commit-approved'
    card1.innerHTML = '<div class="nk-badge nk-badge_color_green nk-event-view__badge">создан</div>'

    // card2: green, delete
    const card2 = document.createElement('div')
    card2.className = 'nk-event-view nk-icon_id_commit-approved'
    card2.innerHTML = '<div class="nk-badge nk-badge_color_red nk-event-view__badge">удалён</div>'

    // card3: yellow, create
    const card3 = document.createElement('div')
    card3.className = 'nk-event-view nk-icon_id_commit-pending'
    card3.innerHTML = '<div class="nk-badge nk-badge_color_green nk-event-view__badge">создан</div>'

    container.appendChild(card1)
    container.appendChild(card2)
    container.appendChild(card3)

    // Фильтруем: статус green + действие create -> только card1
    const { statusStats, actionStats } = applyCombinedFeedFilterToDom({
      container,
      statusFilter: 'green',
      actionFilter: 'create',
    })

    expect(card1.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(card2.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(card3.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)

    // actionStats пересчитан для статуса 'green': среди green (card1, card2) есть 1 create и 1 delete
    expect(actionStats.total).toBe(2)
    expect(actionStats.create).toBe(1)
    expect(actionStats.delete).toBe(1)
    expect(actionStats.edit).toBe(0)

    // statusStats пересчитан для действия 'create': среди create (card1, card3) есть 1 green и 1 yellow
    expect(statusStats.total).toBe(2)
    expect(statusStats.green).toBe(1)
    expect(statusStats.yellow).toBe(1)
  })
})

describe('FeedsFilter Page Adapter: дополнительные фильтры', () => {
  const buildRichFeed = (): {
    container: HTMLElement
    cards: HTMLElement[]
  } => {
    const container = document.createElement('div')

    const card1 = document.createElement('div')
    card1.className = 'nk-event-view nk-icon_id_commit-approved'
    card1.innerHTML = `
      <div class="nk-event-view__user">
        <a class="nk-user-link-view" href="https://n.maps.yandex.ru/users/u1">
          <span class="nk-user-name-view__name">Иван</span>
        </a>
      </div>
      <span data-category-id="rd"></span>
      <div class="nk-event-view__title">
        <a href="https://n.maps.yandex.ru/#!/objects/101">
          <span class="nk-geoobject-preview-opener-view" data-id="101">Ленина, 1</span>
        </a>
      </div>
      <div class="nk-badge nk-badge_color_green nk-event-view__badge">создан</div>
    `

    const card2 = document.createElement('div')
    card2.className = 'nk-event-view nk-icon_id_commit-pending'
    card2.innerHTML = `
      <div class="nk-event-view__user">
        <a class="nk-user-link-view" href="https://n.maps.yandex.ru/users/u2">
          <span class="nk-user-name-view__name">Мария</span>
        </a>
      </div>
      <div class="nk-event-view__title">
        <a href="https://n.maps.yandex.ru/#!/objects/202">
          <span class="nk-geoobject-preview-opener-view" data-id="202">Парк</span>
        </a>
      </div>
      <div class="nk-badge nk-badge_color_green nk-event-view__badge">изменён</div>
    `

    const card3 = document.createElement('div')
    card3.className = 'nk-event-view nk-icon_id_commit-approved'
    card3.innerHTML = `
      <span data-category-id="rd"></span>
      <div class="nk-event-view__title">
        <a href="https://n.maps.yandex.ru/#!/objects/303">
          <span class="nk-geoobject-preview-opener-view" data-id="303">Ленина, 3</span>
        </a>
      </div>
      <div class="nk-badge nk-badge_color_red nk-event-view__badge">удалён</div>
    `

    container.append(card1, card2, card3)
    document.body.appendChild(container)
    return { container, cards: [card1, card2, card3] }
  }

  const currentUser = { key: 'id:u1', publicId: 'u1', normalizedName: 'иван' }

  it('фильтрует по автору, категории, поиску и «только не мои» поверх DOM', () => {
    const { container, cards } = buildRichFeed()

    const byAuthor = applyCombinedFeedFilterToDom({
      container,
      extraFilters: { author: 'id:u2' },
      currentUser,
    })
    expect(byAuthor.visibleCount).toBe(1)
    expect(byAuthor.totalCount).toBe(3)
    expect(cards[0]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(cards[1]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(cards[2]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)

    expect(byAuthor.authorOptions).toEqual([
      { key: 'id:u1', label: 'Иван', count: 1 },
      { key: 'id:u2', label: 'Мария', count: 1 },
      { key: 'unknown', label: '', count: 1 },
    ])
    // Счётчики категорий учитывают уже выбранного автора: у Марии категории нет.
    expect(byAuthor.categoryOptions).toEqual([
      { key: 'rd', label: 'Дороги', count: 0 },
      { key: 'unknown', label: '', count: 1 },
    ])

    const byCategory = applyCombinedFeedFilterToDom({
      container,
      extraFilters: { category: 'unknown' },
    })
    expect(cards[0]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(cards[1]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(cards[2]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(byCategory.visibleCount).toBe(1)

    const byQuery = applyCombinedFeedFilterToDom({
      container,
      extraFilters: { query: 'ленина' },
    })
    expect(cards[0]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(cards[1]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(cards[2]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(byQuery.visibleCount).toBe(2)

    const byQueryId = applyCombinedFeedFilterToDom({
      container,
      extraFilters: { query: '202' },
    })
    expect(cards[1]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(byQueryId.visibleCount).toBe(1)

    const onlyNotMine = applyCombinedFeedFilterToDom({
      container,
      extraFilters: { onlyNotMine: true },
      currentUser,
    })
    expect(cards[0]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(cards[1]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(cards[2]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(onlyNotMine.visibleCount).toBe(2)

    // Без известного текущего пользователя «только не мои» никого не скрывает.
    const noUser = applyCombinedFeedFilterToDom({
      container,
      extraFilters: { onlyNotMine: true },
      currentUser: null,
    })
    expect(noUser.visibleCount).toBe(3)
  })

  it('комбинирует дополнительные фильтры со статусом и действием', () => {
    const { container, cards } = buildRichFeed()

    const result = applyCombinedFeedFilterToDom({
      container,
      statusFilter: 'green',
      actionFilter: 'create',
      extraFilters: { author: 'id:u1', category: 'rd', query: '101' },
      currentUser,
    })

    expect(result.visibleCount).toBe(1)
    expect(cards[0]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(cards[1]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(cards[2]?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(result.statusStats).toMatchObject({ total: 1, green: 1 })
    expect(result.actionStats).toMatchObject({ total: 1, create: 1 })
  })

  it('считает статусы и действия с учётом дополнительных фильтров', () => {
    const { container } = buildRichFeed()

    const result = applyCombinedFeedFilterToDom({
      container,
      extraFilters: { author: 'id:u1' },
    })

    // Автор Иван: одна зелёная карточка, создание.
    expect(result.statusStats).toMatchObject({ total: 1, green: 1, yellow: 0, red: 0 })
    expect(result.actionStats).toMatchObject({ total: 1, create: 1, edit: 0, delete: 0 })
  })

  it('устойчиво разбирает карточки без автора, категории и заголовка', () => {
    const container = document.createElement('div')
    const brokenCard = document.createElement('div')
    brokenCard.className = 'nk-event-view'
    container.appendChild(brokenCard)

    const result = applyCombinedFeedFilterToDom({
      container,
      extraFilters: { author: 'unknown', category: 'unknown' },
    })

    expect(result.visibleCount).toBe(1)
    expect(brokenCard.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(result.authorOptions).toEqual([{ key: 'unknown', label: '', count: 1 }])
    expect(result.categoryOptions).toEqual([{ key: 'unknown', label: '', count: 1 }])
  })
})
