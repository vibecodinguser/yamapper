/**
 * Хранение настроек раздельного вида: режим синхронизации, раскладка,
 * позиция шторки и пресеты слоёв Nakarte.
 */
import { browser } from 'wxt/browser'
import { sanitizeNakarteSettings } from '@/lib/go_to_map_sync'
import {
  clampSplitPosition,
  normalizeSplitLayoutMode,
  normalizeSplitSyncMode,
  SPLIT_DEFAULT_POSITION,
  type SplitLayoutMode,
  type SplitSyncMode,
} from '@/lib/go_to_split_view/core'
import {
  type NakarteLayerPreset,
  normalizePresetsUpdatedAt,
  sanitizeUserPresets,
} from '@/lib/go_to_split_view/presets_file'

export type { NakarteLayerPreset } from '@/lib/go_to_split_view/presets_file'

export const SPLIT_SYNC_MODE_STORAGE_KEY = 'go_to_split_sync_mode'
export const SPLIT_LAYOUT_STORAGE_KEY = 'go_to_split_layout'
export const SPLIT_POSITION_STORAGE_KEY = 'go_to_split_position'
export const NAKARTE_PRESETS_STORAGE_KEY = 'nakarte_split_view_presets'
export const NAKARTE_PRESETS_UPDATED_AT_STORAGE_KEY = 'nakarte_split_view_presets_updated_at'
export const NAKARTE_PRESETS_DIRTY_STORAGE_KEY = 'nakarte_split_view_presets_dirty'
export const NAKARTE_ACTIVE_PRESET_STORAGE_KEY = 'nakarte_split_view_active_preset'

export type SplitViewPreferences = {
  syncMode: SplitSyncMode
  layout: SplitLayoutMode
  splitPosition: number
}

export const DEFAULT_SPLIT_VIEW_PREFERENCES: SplitViewPreferences = {
  syncMode: 'full',
  layout: 'split',
  splitPosition: SPLIT_DEFAULT_POSITION,
}

/** Встроенные наборы подложек Nakarte. Их нельзя удалить. */
export const BUILTIN_NAKARTE_PRESETS: readonly NakarteLayerPreset[] = [
  { id: 'builtin-satellite', name: 'Спутник', settings: 'l=S/K', builtIn: true },
  { id: 'builtin-map', name: 'Карта', settings: 'l=Y', builtIn: true },
  { id: 'builtin-osm', name: 'OSM', settings: 'l=O', builtIn: true },
]

const readStored = async (key: string): Promise<unknown> => {
  try {
    const stored = await browser.storage.local.get(key)
    return stored[key]
  } catch (error) {
    console.warn('[yamapper] split view preference read failed:', error)
    return undefined
  }
}

const writeStored = async (key: string, value: unknown): Promise<void> => {
  try {
    await browser.storage.local.set({ [key]: value })
  } catch (error) {
    console.warn('[yamapper] split view preference save failed:', error)
  }
}

export const getStoredSplitViewPreferences = async (): Promise<SplitViewPreferences> => {
  try {
    const stored = await browser.storage.local.get([
      SPLIT_SYNC_MODE_STORAGE_KEY,
      SPLIT_LAYOUT_STORAGE_KEY,
      SPLIT_POSITION_STORAGE_KEY,
    ])
    return {
      syncMode: normalizeSplitSyncMode(stored[SPLIT_SYNC_MODE_STORAGE_KEY]),
      layout: normalizeSplitLayoutMode(stored[SPLIT_LAYOUT_STORAGE_KEY]),
      splitPosition: clampSplitPosition(stored[SPLIT_POSITION_STORAGE_KEY]),
    }
  } catch (error) {
    console.warn('[yamapper] split view preferences read failed:', error)
    return { ...DEFAULT_SPLIT_VIEW_PREFERENCES }
  }
}

export const saveStoredSyncMode = async (mode: SplitSyncMode): Promise<void> => {
  await writeStored(SPLIT_SYNC_MODE_STORAGE_KEY, normalizeSplitSyncMode(mode))
}

export const saveStoredLayoutMode = async (layout: SplitLayoutMode): Promise<void> => {
  await writeStored(SPLIT_LAYOUT_STORAGE_KEY, normalizeSplitLayoutMode(layout))
}

export const saveStoredSplitPosition = async (position: number): Promise<void> => {
  await writeStored(SPLIT_POSITION_STORAGE_KEY, clampSplitPosition(position))
}

export const getStoredActivePresetId = async (): Promise<string> => {
  const value = await readStored(NAKARTE_ACTIVE_PRESET_STORAGE_KEY)
  return typeof value === 'string' ? value : ''
}

export const saveStoredActivePresetId = async (id: string): Promise<void> => {
  await writeStored(NAKARTE_ACTIVE_PRESET_STORAGE_KEY, id)
}

export type StoredNakartePresetsState = {
  /** Только пользовательские пресеты: встроенные зашиты в коде. */
  presets: NakarteLayerPreset[]
  /** Метка последнего изменения; 0 — пресеты сохранены до синхронизации с Диском. */
  updatedAt: number
}

export const getStoredNakartePresetsState = async (): Promise<StoredNakartePresetsState> => {
  try {
    const stored = await browser.storage.local.get([
      NAKARTE_PRESETS_STORAGE_KEY,
      NAKARTE_PRESETS_UPDATED_AT_STORAGE_KEY,
    ])
    return {
      presets: sanitizeUserPresets(stored[NAKARTE_PRESETS_STORAGE_KEY]),
      updatedAt: normalizePresetsUpdatedAt(stored[NAKARTE_PRESETS_UPDATED_AT_STORAGE_KEY]),
    }
  } catch (error) {
    console.warn('[yamapper] split view presets read failed:', error)
    return { presets: [], updatedAt: 0 }
  }
}

export const getStoredNakartePresetsDirty = async (): Promise<boolean> => {
  const value = await readStored(NAKARTE_PRESETS_DIRTY_STORAGE_KEY)
  return value === true
}

export const setStoredNakartePresetsDirty = async (dirty: boolean): Promise<void> => {
  await writeStored(NAKARTE_PRESETS_DIRTY_STORAGE_KEY, dirty)
}

export const saveStoredNakartePresetsState = async (
  state: StoredNakartePresetsState,
  dirty?: boolean,
): Promise<void> => {
  try {
    const payload: Record<string, unknown> = {
      [NAKARTE_PRESETS_STORAGE_KEY]: sanitizeUserPresets(state.presets),
      [NAKARTE_PRESETS_UPDATED_AT_STORAGE_KEY]: normalizePresetsUpdatedAt(state.updatedAt),
    }
    if (dirty !== undefined) payload[NAKARTE_PRESETS_DIRTY_STORAGE_KEY] = dirty
    await browser.storage.local.set(payload)
  } catch (error) {
    console.warn('[yamapper] split view presets save failed:', error)
  }
}

export const getStoredNakartePresets = async (): Promise<NakarteLayerPreset[]> => {
  const state = await getStoredNakartePresetsState()
  return [...BUILTIN_NAKARTE_PRESETS, ...state.presets]
}

let userPresetWriteQueue: Promise<void> = Promise.resolve()

export const saveStoredNakartePresets = (presets: NakarteLayerPreset[]): Promise<void> => {
  const userPresets = presets.filter((preset) => !preset.builtIn)
  const run = userPresetWriteQueue.then(async () => {
    // Метка должна строго расти даже при сдвиге часов или двух правках в одну
    // миллисекунду: иначе синхронизация примет локальную копию за старую и
    // вернёт удалённые пресеты с Диска.
    const current = await getStoredNakartePresetsState()
    const updatedAt = Math.max(Date.now(), current.updatedAt + 1)
    // Флаг «есть неподтверждённая правка» не даёт более «свежей» метке с
    // другого устройства (или из-за сбитых часов) затереть действие
    // пользователя до того, как оно дойдёт до Диска.
    await saveStoredNakartePresetsState({ presets: userPresets, updatedAt }, true)
  })
  userPresetWriteQueue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

/** Ищет пресет с тем же набором слоёв, что и сохранённые настройки Nakarte. */
export const findMatchingNakartePreset = (
  presets: readonly NakarteLayerPreset[],
  settings: string,
): NakarteLayerPreset | null => {
  const sanitized = sanitizeNakarteSettings(settings)
  if (!sanitized) return null
  return presets.find((preset) => preset.settings === sanitized) ?? null
}

/** Создаёт пользовательский пресет с уникальным id. */
export const createUserNakartePreset = (
  presets: readonly NakarteLayerPreset[],
  name: string,
  settings: string,
): NakarteLayerPreset | null => {
  const sanitized = sanitizeNakarteSettings(settings)
  const trimmedName = name.trim()
  if (!sanitized || !trimmedName) return null

  const usedIds = new Set(presets.map((preset) => preset.id))
  let counter = 1
  let id = `user-${Date.now().toString(36)}-${counter}`
  while (usedIds.has(id)) {
    counter += 1
    id = `user-${Date.now().toString(36)}-${counter}`
  }

  return { id, name: trimmedName, settings: sanitized }
}
