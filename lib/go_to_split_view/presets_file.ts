/**
 * Пользовательские пресеты слоёв Nakarte: тип, санитизация и формат файла
 * на Яндекс.Диске.
 *
 * Формат один для `browser.storage.local` и Диска, поэтому разбор и запись
 * живут здесь и одинаково доступны content script и background.
 */
import { sanitizeNakarteSettings } from '@/lib/go_to_map_sync'

export type NakarteLayerPreset = {
  id: string
  name: string
  settings: string
  builtIn?: boolean
}

export const SPLIT_PRESETS_FILE_VERSION = 1

/** Файл пресетов в собственной папке приложения на Яндекс.Диске. */
export const SPLIT_PRESETS_DISK_PATH = 'Приложения/yamapper/split-view/presets.json'

export type SplitPresetsDiskFile = {
  version: number
  updatedAt: number
  presets: NakarteLayerPreset[]
}

/** Приводит один пресет из хранилища или с Диска к безопасному виду. */
export const sanitizeUserPreset = (value: unknown): NakarteLayerPreset | null => {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<NakarteLayerPreset>
  if (typeof candidate.id !== 'string' || !candidate.id) return null
  if (candidate.builtIn) return null
  if (typeof candidate.name !== 'string' || !candidate.name.trim()) return null
  const settings = sanitizeNakarteSettings(candidate.settings)
  if (!settings) return null

  return {
    id: candidate.id,
    name: candidate.name.trim(),
    settings,
  }
}

/** Санитизирует список пресетов и отбрасывает повторяющиеся id. */
export const sanitizeUserPresets = (value: unknown): NakarteLayerPreset[] => {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const presets: NakarteLayerPreset[] = []
  for (const item of value) {
    const preset = sanitizeUserPreset(item)
    if (!preset || seen.has(preset.id)) continue
    seen.add(preset.id)
    presets.push(preset)
  }
  return presets
}

/** Метка времени изменения в миллисекундах; ноль — «неизвестно». */
export const normalizePresetsUpdatedAt = (value: unknown): number => {
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0) return 0
  return Math.floor(numeric)
}

/** Собирает файл для Диска из пресетов и метки времени. */
export const createSplitPresetsFile = ({
  presets,
  updatedAt,
}: {
  presets: unknown
  updatedAt: unknown
}): SplitPresetsDiskFile | null => {
  if (!Array.isArray(presets)) return null
  const normalizedUpdatedAt = normalizePresetsUpdatedAt(updatedAt)
  if (normalizedUpdatedAt <= 0) return null
  return {
    version: SPLIT_PRESETS_FILE_VERSION,
    updatedAt: normalizedUpdatedAt,
    presets: sanitizeUserPresets(presets),
  }
}

/** Разбирает JSON с Диска; `null` — битый или неизвестный файл. */
export const parseSplitPresetsFile = (text: string): SplitPresetsDiskFile | null => {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const candidate = raw as Record<string, unknown>
  if (candidate.version !== SPLIT_PRESETS_FILE_VERSION) return null
  if (!Array.isArray(candidate.presets)) return null
  const updatedAt = normalizePresetsUpdatedAt(candidate.updatedAt)
  if (updatedAt <= 0) return null

  return {
    version: SPLIT_PRESETS_FILE_VERSION,
    updatedAt,
    presets: sanitizeUserPresets(candidate.presets),
  }
}

export const serializeSplitPresetsFile = (file: SplitPresetsDiskFile): string =>
  JSON.stringify(file, null, 2)
