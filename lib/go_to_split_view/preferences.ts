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

export const SPLIT_SYNC_MODE_STORAGE_KEY = 'go_to_split_sync_mode'
export const SPLIT_LAYOUT_STORAGE_KEY = 'go_to_split_layout'
export const SPLIT_POSITION_STORAGE_KEY = 'go_to_split_position'
export const NAKARTE_PRESETS_STORAGE_KEY = 'nakarte_split_view_presets'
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

export type NakarteLayerPreset = {
  id: string
  name: string
  settings: string
  builtIn?: boolean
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

const parseStoredPreset = (value: unknown): NakarteLayerPreset | null => {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<NakarteLayerPreset>
  if (typeof candidate.id !== 'string' || !candidate.id) return null
  if (typeof candidate.name !== 'string' || !candidate.name.trim()) return null
  const settings = sanitizeNakarteSettings(candidate.settings)
  if (!settings) return null

  return {
    id: candidate.id,
    name: candidate.name.trim(),
    settings,
  }
}

export const getStoredNakartePresets = async (): Promise<NakarteLayerPreset[]> => {
  const value = await readStored(NAKARTE_PRESETS_STORAGE_KEY)
  const userPresets = Array.isArray(value)
    ? value.map(parseStoredPreset).filter((preset): preset is NakarteLayerPreset => preset !== null)
    : []
  return [...BUILTIN_NAKARTE_PRESETS, ...userPresets]
}

export const saveStoredNakartePresets = async (presets: NakarteLayerPreset[]): Promise<void> => {
  const userPresets = presets
    .filter((preset) => !preset.builtIn)
    .map(parseStoredPreset)
    .filter((preset): preset is NakarteLayerPreset => preset !== null)
  await writeStored(NAKARTE_PRESETS_STORAGE_KEY, userPresets)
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
