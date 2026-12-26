import { browser } from 'wxt/browser'

export const AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY = 'area_measure_button_enabled'

/** Кнопка измерения площади видна по умолчанию; явно сохранённое `false` уважается. */
export const getStoredAreaMeasureButtonEnabled = async (): Promise<boolean> => {
  const stored = await browser.storage.local.get(AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY)
  const value = stored[AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY]
  return value === undefined ? true : Boolean(value)
}

export const setStoredAreaMeasureButtonEnabled = async (enabled: boolean): Promise<void> => {
  await browser.storage.local.set({ [AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY]: enabled })
}
