import { browser } from 'wxt/browser'
import { type FeedFilterState, normalizeFeedFilterState } from './core'

export const FEEDS_FILTER_PRESETS_STORAGE_KEY = 'feeds_filter_presets'
export const FEEDS_FILTER_PRESETS_LIMIT = 50

/**
 * Сохранённая комбинация фильтров ленты. Подписи автора и категории лежат
 * рядом с ключами, чтобы пресет читался до того, как лента догрузит карточки.
 */
export interface FeedFilterPreset extends FeedFilterState {
  id: string
  name: string
  authorLabel: string
  categoryLabel: string
  createdAt: number
}

export interface FeedFilterPresetLabels {
  authorLabel?: string
  categoryLabel?: string
}

const readString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const createPresetId = (): string => {
  const cryptoApi = globalThis.crypto as Crypto | undefined
  if (cryptoApi?.randomUUID) {
    return cryptoApi.randomUUID()
  }
  return `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Создаёт пресет из текущего состояния фильтров. */
export const makeFeedFilterPreset = (
  name: string,
  state: FeedFilterState,
  labels: FeedFilterPresetLabels = {},
): FeedFilterPreset => {
  const normalized = normalizeFeedFilterState(state)
  return {
    ...normalized,
    id: createPresetId(),
    name: readString(name) || 'Пресет',
    authorLabel: readString(labels.authorLabel),
    categoryLabel: readString(labels.categoryLabel),
    createdAt: Date.now(),
  }
}

/** Приводит одну запись из хранилища к пресету; мусор возвращает `null`. */
export const normalizeFeedFilterPreset = (raw: unknown): FeedFilterPreset | null => {
  if (!raw || typeof raw !== 'object') return null
  const source = raw as Record<string, unknown>
  const state = normalizeFeedFilterState(source)
  const id = readString(source.id)
  const name = readString(source.name)
  if (!id || !name) return null
  const createdAt =
    typeof source.createdAt === 'number' && Number.isFinite(source.createdAt)
      ? source.createdAt
      : Date.now()
  return {
    ...state,
    id,
    name,
    authorLabel: readString(source.authorLabel),
    categoryLabel: readString(source.categoryLabel),
    createdAt,
  }
}

/** Разбирает список пресетов из хранилища, отбрасывая неизвестные записи. */
export const normalizeFeedFilterPresets = (raw: unknown): FeedFilterPreset[] => {
  if (!Array.isArray(raw)) return []
  const result: FeedFilterPreset[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const preset = normalizeFeedFilterPreset(item)
    if (!preset || seen.has(preset.id)) continue
    seen.add(preset.id)
    result.push(preset)
    if (result.length >= FEEDS_FILTER_PRESETS_LIMIT) break
  }
  return result
}

/**
 * Добавляет пресет или заменяет существующий с тем же именем: повторное
 * сохранение под тем же названием обновляет комбинацию, а не плодит дубли.
 */
export const upsertFeedFilterPreset = (
  presets: readonly FeedFilterPreset[],
  preset: FeedFilterPreset,
): FeedFilterPreset[] => {
  const normalizedName = preset.name.trim().toLowerCase()
  const existing = presets.find((item) => item.name.trim().toLowerCase() === normalizedName)
  if (existing) {
    return presets.map((item) =>
      item.id === existing.id
        ? { ...preset, id: existing.id, createdAt: existing.createdAt }
        : item,
    )
  }
  const next = [...presets, preset]
  if (next.length > FEEDS_FILTER_PRESETS_LIMIT) {
    next.splice(0, next.length - FEEDS_FILTER_PRESETS_LIMIT)
  }
  return next
}

export const removeFeedFilterPreset = (
  presets: readonly FeedFilterPreset[],
  presetId: string,
): FeedFilterPreset[] => presets.filter((item) => item.id !== presetId)

/** Читает пресеты из хранилища браузера. Ошибка чтения не ломает ленту. */
export const loadFeedFilterPresets = async (): Promise<FeedFilterPreset[]> => {
  try {
    const stored = await browser.storage.local.get(FEEDS_FILTER_PRESETS_STORAGE_KEY)
    return normalizeFeedFilterPresets(stored[FEEDS_FILTER_PRESETS_STORAGE_KEY])
  } catch {
    return []
  }
}

/** Сохраняет пресеты в хранилище браузера. */
export const saveFeedFilterPresets = async (
  presets: readonly FeedFilterPreset[],
): Promise<void> => {
  await browser.storage.local.set({
    [FEEDS_FILTER_PRESETS_STORAGE_KEY]: normalizeFeedFilterPresets([...presets]),
  })
}
