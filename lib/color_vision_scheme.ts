import { browser } from 'wxt/browser'

export const COLOR_VISION_SCHEME_STORAGE_KEY = 'color_vision_scheme'
/** Атрибут на `<html>`: по нему CSS выбирает палитру схемы. */
export const COLOR_VISION_SCHEME_ATTRIBUTE = 'data-yamapper-color-scheme'

export type ColorVisionScheme = 'protanopia' | 'deuteranopia' | 'tritanopia'

export const isColorVisionScheme = (value: unknown): value is ColorVisionScheme =>
  value === 'protanopia' || value === 'deuteranopia' || value === 'tritanopia'

export const getStoredColorVisionScheme = async (): Promise<ColorVisionScheme | null> => {
  const stored = await browser.storage.local.get(COLOR_VISION_SCHEME_STORAGE_KEY)
  const value = stored[COLOR_VISION_SCHEME_STORAGE_KEY]
  return isColorVisionScheme(value) ? value : null
}

export const setStoredColorVisionScheme = async (
  scheme: ColorVisionScheme | null,
): Promise<void> => {
  if (scheme) {
    await browser.storage.local.set({ [COLOR_VISION_SCHEME_STORAGE_KEY]: scheme })
  } else {
    await browser.storage.local.remove(COLOR_VISION_SCHEME_STORAGE_KEY)
  }
}

export const applyColorVisionSchemeTo = (
  target: HTMLElement,
  scheme: ColorVisionScheme | null,
): void => {
  if (scheme) {
    target.setAttribute(COLOR_VISION_SCHEME_ATTRIBUTE, scheme)
  } else {
    target.removeAttribute(COLOR_VISION_SCHEME_ATTRIBUTE)
  }
}

export const removeColorVisionSchemeFrom = (target: HTMLElement): void => {
  target.removeAttribute(COLOR_VISION_SCHEME_ATTRIBUTE)
}

export const observeColorVisionScheme = (
  onChange: (scheme: ColorVisionScheme | null) => void,
): (() => void) => {
  let disposed = false

  getStoredColorVisionScheme()
    .then((scheme) => {
      if (!disposed) onChange(scheme)
    })
    .catch((error: unknown) => {
      console.warn('[yamapper] load color vision scheme failed:', error)
    })

  const handleStorageChange = (
    changes: Record<string, { newValue?: unknown }>,
    area: string,
  ): void => {
    if (area !== 'local' || !(COLOR_VISION_SCHEME_STORAGE_KEY in changes)) return
    const nextValue = changes[COLOR_VISION_SCHEME_STORAGE_KEY]?.newValue
    onChange(isColorVisionScheme(nextValue) ? nextValue : null)
  }

  browser.storage.onChanged.addListener(handleStorageChange)
  return () => {
    disposed = true
    browser.storage.onChanged.removeListener(handleStorageChange)
  }
}

/** Применяет сохранённую схему к документу и следит за её сменой. */
export const initColorVisionScheme = (): (() => void) =>
  observeColorVisionScheme((scheme) => {
    applyColorVisionSchemeTo(document.documentElement, scheme)
  })
