import { browser } from 'wxt/browser'
import {
  DEFAULT_STROKE_COLOR_ENABLED,
  getEffectiveStrokeColor,
  STROKE_COLOR_ENABLED_STORAGE_KEY,
  STROKE_COLOR_STORAGE_KEY,
  toStrokeColorInputValue,
} from '@/lib/stroke_color'

export const getStoredStrokeColorRaw = async (): Promise<string> => {
  const stored = await browser.storage.local.get(STROKE_COLOR_STORAGE_KEY)
  const value = stored[STROKE_COLOR_STORAGE_KEY]
  return typeof value === 'string' ? toStrokeColorInputValue(value) : ''
}

export const setStoredStrokeColorRaw = async (raw: string): Promise<string> => {
  const normalizedRaw = toStrokeColorInputValue(raw)
  await browser.storage.local.set({ [STROKE_COLOR_STORAGE_KEY]: normalizedRaw })
  return getEffectiveStrokeColor(normalizedRaw)
}

export const getStoredStrokeColorEnabled = async (): Promise<boolean> => {
  const stored = await browser.storage.local.get(STROKE_COLOR_ENABLED_STORAGE_KEY)
  const value = stored[STROKE_COLOR_ENABLED_STORAGE_KEY]
  return typeof value === 'boolean' ? value : DEFAULT_STROKE_COLOR_ENABLED
}

export const setStoredStrokeColorEnabled = async (enabled: boolean): Promise<void> => {
  await browser.storage.local.set({ [STROKE_COLOR_ENABLED_STORAGE_KEY]: enabled })
}
