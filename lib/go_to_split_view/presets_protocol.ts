/**
 * Контракт сообщений между панелью раздельного вида (content script) и
 * background для хранения пресетов слоёв Nakarte на Яндекс.Диске.
 */
import type { SplitPresetsDiskFile } from '@/lib/go_to_split_view/presets_file'

export const SPLIT_PRESETS_LOAD_ACTION = 'SPLIT_PRESETS_LOAD'
export const SPLIT_PRESETS_SAVE_ACTION = 'SPLIT_PRESETS_SAVE'

export type SplitPresetsLoadResponse =
  | { ok: true; file: SplitPresetsDiskFile | null }
  | { ok: false; error: string }

export type SplitPresetsSaveResponse = { ok: true } | { ok: false; error: string }
