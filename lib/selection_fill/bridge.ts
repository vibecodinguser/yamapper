/**
 * Мост настроек заливки между изолированным и MAIN мирами.
 *
 * MAIN-скрипт не имеет доступа к `browser.storage`, поэтому изолированный
 * скрипт читает настройки и передаёт их через `window.postMessage`. MAIN-скрипт
 * при старте просит актуальные настройки, чтобы не ждать следующего изменения.
 */
import { NMAPS_ORIGIN } from '@/lib/extension_origins'
import {
  normalizeSelectionFillSettings,
  SELECTION_FILL_WINDOW_KEY,
  type SelectionFillSettings,
} from './core'

export const SELECTION_FILL_MESSAGE_TYPE = 'nmap:selection-fill'
const SELECTION_FILL_REQUEST_TYPE = 'nmap:selection-fill-request'
export const SELECTION_FILL_DISPOSE_TYPE = 'nmap:selection-fill-dispose'

type SelectionFillMessage = {
  type: typeof SELECTION_FILL_MESSAGE_TYPE
  settings: SelectionFillSettings
}

type SelectionFillDisposeMessage = {
  type: typeof SELECTION_FILL_DISPOSE_TYPE
}

export const postSelectionFillMessage = (settings: SelectionFillSettings): void => {
  if (typeof window === 'undefined') return
  window.postMessage(
    {
      type: SELECTION_FILL_MESSAGE_TYPE,
      settings: normalizeSelectionFillSettings(settings),
    } satisfies SelectionFillMessage,
    NMAPS_ORIGIN,
  )
}

export const requestSelectionFillFromPage = (): void => {
  if (typeof window === 'undefined') return
  window.postMessage({ type: SELECTION_FILL_REQUEST_TYPE }, NMAPS_ORIGIN)
}

/** Сообщает MAIN-миру, что расширение выгружается: пора убрать полигоны. */
export const postSelectionFillDispose = (): void => {
  if (typeof window === 'undefined') return
  window.postMessage(
    { type: SELECTION_FILL_DISPOSE_TYPE } satisfies SelectionFillDisposeMessage,
    NMAPS_ORIGIN,
  )
}

export const isSelectionFillDispose = (data: unknown): boolean =>
  Boolean(data) &&
  typeof data === 'object' &&
  (data as { type?: string }).type === SELECTION_FILL_DISPOSE_TYPE

export const parseSelectionFillMessage = (data: unknown): SelectionFillSettings | null => {
  if (!data || typeof data !== 'object') return null
  const message = data as Partial<SelectionFillMessage>
  if (message.type !== SELECTION_FILL_MESSAGE_TYPE) return null
  return normalizeSelectionFillSettings(message.settings)
}

export const isSelectionFillRequest = (data: unknown): boolean =>
  Boolean(data) &&
  typeof data === 'object' &&
  (data as { type?: string }).type === SELECTION_FILL_REQUEST_TYPE

/** Кладёт настройки в окно: так MAIN-скрипт и тесты видят последнее значение. */
export const publishSelectionFillSettings = (settings: SelectionFillSettings): void => {
  if (typeof window === 'undefined') return
  window[SELECTION_FILL_WINDOW_KEY] = normalizeSelectionFillSettings(settings)
}
