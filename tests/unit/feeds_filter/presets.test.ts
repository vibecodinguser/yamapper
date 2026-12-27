// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import { createDefaultFeedFilterState, type FeedFilterState } from '@/lib/feeds_filter/core'
import {
  FEEDS_FILTER_PRESETS_LIMIT,
  FEEDS_FILTER_PRESETS_STORAGE_KEY,
  loadFeedFilterPresets,
  makeFeedFilterPreset,
  normalizeFeedFilterPreset,
  normalizeFeedFilterPresets,
  removeFeedFilterPreset,
  saveFeedFilterPresets,
  upsertFeedFilterPreset,
} from '@/lib/feeds_filter/presets'
import { resetBrowserMocks } from '../../setup/browser_mock'

const state = (patch: Partial<FeedFilterState> = {}): FeedFilterState => ({
  ...createDefaultFeedFilterState(),
  ...patch,
})

describe('presets: сохранённые наборы фильтров', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
  })

  it('создаёт пресет из состояния и сохраняет подписи автора и категории', () => {
    const preset = makeFeedFilterPreset(
      '  Мои дороги  ',
      state({
        status: 'green',
        action: 'edit',
        author: 'id:u1',
        category: 'road',
        query: 'Ленина',
        onlyNotMine: true,
      }),
      { authorLabel: 'Иван', categoryLabel: 'Дороги' },
    )

    expect(preset.name).toBe('Мои дороги')
    expect(preset.id).toBeTruthy()
    expect(preset).toMatchObject({
      status: 'green',
      action: 'edit',
      author: 'id:u1',
      category: 'road',
      query: 'Ленина',
      onlyNotMine: true,
      authorLabel: 'Иван',
      categoryLabel: 'Дороги',
    })
  })

  it('санитизирует неизвестные и битые поля пресета', () => {
    const preset = normalizeFeedFilterPreset({
      id: 'p1',
      name: 'Битый',
      status: 'nonsense',
      action: 42,
      author: null,
      category: '',
      query: 7,
      onlyNotMine: 'yes',
      createdAt: Number.NaN,
    })

    expect(preset).not.toBeNull()
    expect(preset).toMatchObject({
      id: 'p1',
      name: 'Битый',
      status: 'all',
      action: 'all',
      author: 'all',
      category: 'all',
      query: '',
      onlyNotMine: false,
      authorLabel: '',
      categoryLabel: '',
    })
    expect(Number.isFinite(preset?.createdAt)).toBe(true)
  })

  it('отбрасывает записи без id или имени и не падает на мусоре', () => {
    expect(normalizeFeedFilterPreset(null)).toBeNull()
    expect(normalizeFeedFilterPreset('preset')).toBeNull()
    expect(normalizeFeedFilterPreset({ name: 'Без id' })).toBeNull()
    expect(normalizeFeedFilterPreset({ id: 'p1' })).toBeNull()
  })

  it('фильтрует список, убирает дубли id и ограничивает длину', () => {
    const raw = [
      { id: 'a', name: 'Первый' },
      { id: 'a', name: 'Дубль' },
      null,
      { name: 'Без id' },
      ...Array.from({ length: FEEDS_FILTER_PRESETS_LIMIT + 5 }, (_, index) => ({
        id: `p-${index}`,
        name: `Пресет ${index}`,
      })),
    ]

    const presets = normalizeFeedFilterPresets(raw)
    expect(presets).toHaveLength(FEEDS_FILTER_PRESETS_LIMIT)
    expect(presets[0]).toMatchObject({ id: 'a', name: 'Первый' })
    expect(new Set(presets.map((item) => item.id)).size).toBe(FEEDS_FILTER_PRESETS_LIMIT)
  })

  it('upsert заменяет пресет с тем же именем без учёта регистра и пробелов', () => {
    const first = makeFeedFilterPreset('Дороги', state({ author: 'id:u1' }))
    const presets = [first]

    const replacement = makeFeedFilterPreset('  дороги ', state({ author: 'id:u2' }))
    const next = upsertFeedFilterPreset(presets, replacement)

    expect(next).toHaveLength(1)
    expect(next[0]?.id).toBe(first.id)
    expect(next[0]?.author).toBe('id:u2')
    expect(next[0]?.createdAt).toBe(first.createdAt)
  })

  it('upsert добавляет новый пресет и уважает лимит', () => {
    let presets = [] as ReturnType<typeof makeFeedFilterPreset>[]
    for (let i = 0; i < FEEDS_FILTER_PRESETS_LIMIT + 2; i++) {
      presets = upsertFeedFilterPreset(presets, makeFeedFilterPreset(`Пресет ${i}`, state()))
    }

    expect(presets).toHaveLength(FEEDS_FILTER_PRESETS_LIMIT)
    expect(presets[0]?.name).toBe('Пресет 2')
    expect(presets.at(-1)?.name).toBe(`Пресет ${FEEDS_FILTER_PRESETS_LIMIT + 1}`)
  })

  it('remove убирает пресет по id и не трогает остальные', () => {
    const first = makeFeedFilterPreset('Первый', state())
    const second = makeFeedFilterPreset('Второй', state())
    expect(removeFeedFilterPreset([first, second], first.id)).toEqual([second])
  })

  it('сохраняет пресеты в браузер и читает их после повторной загрузки', async () => {
    const saved = [
      makeFeedFilterPreset('Дороги', state({ category: 'road' }), { categoryLabel: 'Дороги' }),
      makeFeedFilterPreset('Чужие правки', state({ onlyNotMine: true })),
    ]

    await saveFeedFilterPresets(saved)
    expect(await loadFeedFilterPresets()).toHaveLength(2)

    // Имитация перезагрузки: читаем напрямую из хранилища и нормализуем заново.
    const stored = await browser.storage.local.get(FEEDS_FILTER_PRESETS_STORAGE_KEY)
    const reloaded = normalizeFeedFilterPresets(stored[FEEDS_FILTER_PRESETS_STORAGE_KEY])
    expect(reloaded).toEqual(saved)
  })

  it('возвращает пустой список, если в хранилище мусор', async () => {
    await browser.storage.local.set({ [FEEDS_FILTER_PRESETS_STORAGE_KEY]: 'not-an-array' })
    expect(await loadFeedFilterPresets()).toEqual([])
  })
})
