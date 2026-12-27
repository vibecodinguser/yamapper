import { browser } from 'wxt/browser'
import {
  GEOMETRY_CLIPBOARD_STORAGE_KEY,
  type GeometryClipboard,
  normalizeGeometryClipboard,
} from './types'

export const readGeometryClipboard = async (): Promise<GeometryClipboard | null> => {
  try {
    const stored = await browser.storage.local.get(GEOMETRY_CLIPBOARD_STORAGE_KEY)
    return normalizeGeometryClipboard(stored[GEOMETRY_CLIPBOARD_STORAGE_KEY])
  } catch {
    return null
  }
}

export const writeGeometryClipboard = async (entry: GeometryClipboard): Promise<void> => {
  const normalized = normalizeGeometryClipboard(entry)
  if (!normalized) {
    throw new Error('Пустой буфер геометрии')
  }
  await browser.storage.local.set({ [GEOMETRY_CLIPBOARD_STORAGE_KEY]: normalized })
}

export const clearGeometryClipboard = async (): Promise<void> => {
  await browser.storage.local.remove(GEOMETRY_CLIPBOARD_STORAGE_KEY)
}
