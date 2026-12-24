/**
 * Хранение настроек заливки выделенного объекта.
 */
import { browser } from 'wxt/browser'
import {
  normalizeSelectionFillSettings,
  SELECTION_FILL_STORAGE_KEY,
  type SelectionFillSettings,
} from './core'

export const getStoredSelectionFillSettings = async (): Promise<SelectionFillSettings> => {
  const stored = await browser.storage.local.get(SELECTION_FILL_STORAGE_KEY)
  return normalizeSelectionFillSettings(stored[SELECTION_FILL_STORAGE_KEY])
}

export const setStoredSelectionFillSettings = async (
  settings: SelectionFillSettings,
): Promise<void> => {
  await browser.storage.local.set({
    [SELECTION_FILL_STORAGE_KEY]: normalizeSelectionFillSettings(settings),
  })
}
