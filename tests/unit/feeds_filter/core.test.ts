import { describe, expect, it } from 'vitest'
import {
  calculateFeedActionsStats,
  calculateFeedStats,
  collectFeedFacetOptions,
  createDefaultFeedFilterState,
  type FeedEventItem,
  filterFeedEvents,
  isCardVisibleByCombinedFilter,
  isCardVisibleByFilters,
  normalizeFeedFilterState,
} from '@/lib/feeds_filter/core'

describe('FeedsFilter Core Domain (TDD slice: pure logic without DOM)', () => {
  const sampleEvents: FeedEventItem[] = [
    { id: '1', status: 'published', action: 'create' },
    { id: '2', status: 'green', action: 'edit' },
    { id: '3', status: 'green', action: 'delete' },
    { id: '4', status: 'yellow', action: 'edit' },
    { id: '5', status: 'red', action: 'delete' },
    { id: '6', status: 'other', action: 'create' },
  ]

  it('вычисляет статистику по статусам событий ленты', () => {
    const stats = calculateFeedStats(sampleEvents)

    expect(stats.total).toBe(6)
    expect(stats.published).toBe(1)
    expect(stats.green).toBe(2)
    expect(stats.yellow).toBe(1)
    expect(stats.red).toBe(1)
  })

  it('вычисляет статистику по действиям событий ленты', () => {
    const stats = calculateFeedActionsStats(sampleEvents)

    expect(stats.total).toBe(6)
    expect(stats.create).toBe(2)
    expect(stats.edit).toBe(2)
    expect(stats.delete).toBe(2)
  })

  it('корректно фильтрует события по выбранному статусу', () => {
    const onlyGreen = filterFeedEvents({ events: sampleEvents, filter: 'green' })
    expect(onlyGreen).toHaveLength(2)
    expect(onlyGreen.every((e) => e.status === 'green')).toBe(true)

    const allEvents = filterFeedEvents({ events: sampleEvents, filter: 'all' })
    expect(allEvents).toHaveLength(6)
  })

  it('isCardVisibleByCombinedFilter проверяет условие логического И между статусом и действием', () => {
    const item = { status: 'green' as const, action: 'create' as const }

    expect(isCardVisibleByCombinedFilter(item, 'all', 'all')).toBe(true)
    expect(isCardVisibleByCombinedFilter(item, 'green', 'create')).toBe(true)
    expect(isCardVisibleByCombinedFilter(item, 'green', 'delete')).toBe(false)
    expect(isCardVisibleByCombinedFilter(item, 'red', 'create')).toBe(false)
    expect(isCardVisibleByCombinedFilter(item, 'all', 'create')).toBe(true)
    expect(isCardVisibleByCombinedFilter(item, 'green', 'all')).toBe(true)
  })
})

describe('FeedsFilter Core Domain: дополнительные фильтры и счётчики', () => {
  const events: FeedEventItem[] = [
    {
      id: '1',
      status: 'green',
      action: 'create',
      author: 'id:u1',
      authorLabel: 'Иван',
      category: 'road',
      categoryLabel: 'Дороги',
      objectId: '101',
      objectTitle: 'Ленина, 1',
      isMine: true,
    },
    {
      id: '2',
      status: 'yellow',
      action: 'edit',
      author: 'id:u2',
      authorLabel: 'Мария',
      category: 'unknown',
      objectId: '202',
      objectTitle: 'Парк',
      isMine: false,
    },
    {
      id: '3',
      status: 'green',
      action: 'delete',
      author: 'unknown',
      category: 'road',
      categoryLabel: 'Дороги',
      objectId: '303',
      objectTitle: 'Ленина, 3',
      isMine: false,
    },
  ]

  it('нормализует мусор в состоянии фильтров к значениям по умолчанию', () => {
    const state = normalizeFeedFilterState({
      status: 'nonsense',
      action: 42,
      author: null,
      category: '',
      query: 7,
      onlyNotMine: 'yes',
    })

    expect(state).toEqual({
      status: 'all',
      action: 'all',
      author: 'all',
      category: 'all',
      query: '',
      onlyNotMine: false,
    })
  })

  it('сохраняет unknown в качестве допустимого ключа автора и категории', () => {
    const state = normalizeFeedFilterState({
      status: 'green',
      action: 'create',
      author: 'unknown',
      category: 'unknown',
      query: '  Ленина ',
      onlyNotMine: true,
    })

    expect(state).toEqual({
      status: 'green',
      action: 'create',
      author: 'unknown',
      category: 'unknown',
      query: '  Ленина ',
      onlyNotMine: true,
    })
  })

  it('комбинирует фильтры статуса, действия, автора, категории, поиска и «только не мои»', () => {
    const all = { ...createDefaultFeedFilterState() }
    expect(events.filter((item) => isCardVisibleByFilters(item, all))).toHaveLength(3)

    const byAuthor = { ...all, author: 'id:u1' }
    expect(
      events.filter((item) => isCardVisibleByFilters(item, byAuthor)).map((e) => e.id),
    ).toEqual(['1'])

    const byCategory = { ...all, category: 'road' }
    expect(
      events.filter((item) => isCardVisibleByFilters(item, byCategory)).map((e) => e.id),
    ).toEqual(['1', '3'])

    const unknownCategory = { ...all, category: 'unknown' }
    expect(
      events.filter((item) => isCardVisibleByFilters(item, unknownCategory)).map((e) => e.id),
    ).toEqual(['2'])

    const byQueryTitle = { ...all, query: 'ленина' }
    expect(
      events.filter((item) => isCardVisibleByFilters(item, byQueryTitle)).map((e) => e.id),
    ).toEqual(['1', '3'])

    const byQueryId = { ...all, query: '202' }
    expect(
      events.filter((item) => isCardVisibleByFilters(item, byQueryId)).map((e) => e.id),
    ).toEqual(['2'])

    const onlyNotMine = { ...all, onlyNotMine: true }
    expect(
      events.filter((item) => isCardVisibleByFilters(item, onlyNotMine)).map((e) => e.id),
    ).toEqual(['2', '3'])

    const combined = {
      ...all,
      status: 'green' as const,
      action: 'create' as const,
      author: 'id:u1',
      category: 'road',
      query: '101',
    }
    expect(
      events.filter((item) => isCardVisibleByFilters(item, combined)).map((e) => e.id),
    ).toEqual(['1'])
  })

  it('не роняет карточки без автора и категории при фильтрации по unknown', () => {
    const unknownAuthor = { ...createDefaultFeedFilterState(), author: 'unknown' }
    const visible = events.filter((item) => isCardVisibleByFilters(item, unknownAuthor))
    expect(visible.map((item) => item.id)).toEqual(['3'])
  })

  it('собирает счётчики авторов и категорий с подписями и unknown в конце', () => {
    const authorOptions = collectFeedFacetOptions(events, 'author')
    expect(authorOptions).toEqual([
      { key: 'id:u1', label: 'Иван', count: 1 },
      { key: 'id:u2', label: 'Мария', count: 1 },
      { key: 'unknown', label: '', count: 1 },
    ])

    const categoryOptions = collectFeedFacetOptions(events, 'category')
    expect(categoryOptions).toEqual([
      { key: 'road', label: 'Дороги', count: 2 },
      { key: 'unknown', label: '', count: 1 },
    ])
  })

  it('учитывает в счётчиках остальные активные фильтры', () => {
    const authorOptions = collectFeedFacetOptions(
      events,
      'author',
      (event) => event.status === 'green',
    )
    expect(authorOptions).toEqual([
      { key: 'id:u1', label: 'Иван', count: 1 },
      { key: 'id:u2', label: 'Мария', count: 0 },
      { key: 'unknown', label: '', count: 1 },
    ])
  })
})
