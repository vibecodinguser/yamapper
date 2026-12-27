/**
 * Хранение метаданных слоёв, пресетов и настройки кнопки в `storage.local`.
 */

import { browser } from 'wxt/browser'
import {
  LAYERS_BUTTON_ENABLED_STORAGE_KEY,
  LAYERS_STATE_STORAGE_KEY,
  type LayersState,
  normalizeLayersState,
} from './model'

export const getStoredLayersState = async (): Promise<LayersState> => {
  try {
    const stored = await browser.storage.local.get(LAYERS_STATE_STORAGE_KEY)
    return normalizeLayersState(stored[LAYERS_STATE_STORAGE_KEY])
  } catch {
    return normalizeLayersState(null)
  }
}

let stateWriteChain: Promise<void> = Promise.resolve()

/** Сохраняет состояние, сериализуя одновременные записи попапа. */
export const setStoredLayersState = (state: LayersState): Promise<LayersState> => {
  const normalized = normalizeLayersState(state)
  const next = stateWriteChain.then(async () => {
    await browser.storage.local.set({ [LAYERS_STATE_STORAGE_KEY]: normalized })
  })
  stateWriteChain = next.then(
    () => undefined,
    () => undefined,
  )
  return next.then(() => normalized)
}

/** Обновляет состояние атомарно относительно других записей этого окна. */
export const updateStoredLayersState = (
  updater: (state: LayersState) => LayersState,
): Promise<LayersState> => {
  const next = stateWriteChain.then(async () => {
    const stored = await browser.storage.local.get(LAYERS_STATE_STORAGE_KEY)
    const current = normalizeLayersState(stored[LAYERS_STATE_STORAGE_KEY])
    const normalized = normalizeLayersState(updater(current))
    await browser.storage.local.set({ [LAYERS_STATE_STORAGE_KEY]: normalized })
    return normalized
  })
  stateWriteChain = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

/**
 * Включена ли кнопка слоёв.
 *
 * По умолчанию включена: иначе функцию нужно сначала найти в настройках.
 */
export const getStoredLayersButtonEnabled = async (): Promise<boolean> => {
  const stored = await browser.storage.local.get(LAYERS_BUTTON_ENABLED_STORAGE_KEY)
  const value = stored[LAYERS_BUTTON_ENABLED_STORAGE_KEY]
  return value === undefined ? true : Boolean(value)
}

export const setStoredLayersButtonEnabled = async (enabled: boolean): Promise<void> => {
  await browser.storage.local.set({ [LAYERS_BUTTON_ENABLED_STORAGE_KEY]: enabled })
}
