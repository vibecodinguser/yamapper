// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import { useColorVisionScheme } from '@/hooks/useColorVisionScheme'
import {
  applyColorVisionSchemeTo,
  COLOR_VISION_SCHEME_ATTRIBUTE,
  COLOR_VISION_SCHEME_STORAGE_KEY,
  getStoredColorVisionScheme,
  initColorVisionScheme,
  removeColorVisionSchemeFrom,
  setStoredColorVisionScheme,
} from '@/lib/color_vision_scheme'
import { resetBrowserMocks } from '../setup/browser_mock'

describe('цветовые схемы для дальтонизма', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
    document.documentElement.removeAttribute(COLOR_VISION_SCHEME_ATTRIBUTE)
  })

  it('по умолчанию схемы нет', async () => {
    expect(await getStoredColorVisionScheme()).toBeNull()
  })

  it('сохраняет, меняет и сбрасывает выбранную схему', async () => {
    await setStoredColorVisionScheme('protanopia')
    expect(await getStoredColorVisionScheme()).toBe('protanopia')

    await setStoredColorVisionScheme('deuteranopia')
    expect(await getStoredColorVisionScheme()).toBe('deuteranopia')

    await setStoredColorVisionScheme('tritanopia')
    expect(await getStoredColorVisionScheme()).toBe('tritanopia')

    await setStoredColorVisionScheme(null)
    expect(await getStoredColorVisionScheme()).toBeNull()
  })

  it('игнорирует неизвестное значение в хранилище', async () => {
    await browser.storage.local.set({ [COLOR_VISION_SCHEME_STORAGE_KEY]: 'unknown' })
    expect(await getStoredColorVisionScheme()).toBeNull()
  })

  it('ставит и снимает атрибут схемы на элементе', () => {
    const target = document.createElement('div')
    applyColorVisionSchemeTo(target, 'deuteranopia')
    expect(target.getAttribute(COLOR_VISION_SCHEME_ATTRIBUTE)).toBe('deuteranopia')

    applyColorVisionSchemeTo(target, 'tritanopia')
    expect(target.getAttribute(COLOR_VISION_SCHEME_ATTRIBUTE)).toBe('tritanopia')

    applyColorVisionSchemeTo(target, null)
    expect(target.hasAttribute(COLOR_VISION_SCHEME_ATTRIBUTE)).toBe(false)

    applyColorVisionSchemeTo(target, 'protanopia')
    removeColorVisionSchemeFrom(target)
    expect(target.hasAttribute(COLOR_VISION_SCHEME_ATTRIBUTE)).toBe(false)
  })

  it('инициализация применяет сохранённую схему к документу', async () => {
    await setStoredColorVisionScheme('protanopia')
    const stop = initColorVisionScheme()
    try {
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(document.documentElement.getAttribute(COLOR_VISION_SCHEME_ATTRIBUTE)).toBe(
        'protanopia',
      )
    } finally {
      stop()
    }
  })

  it('хук стартует без схемы и сохраняет выбор', async () => {
    const { result } = renderHook(() => useColorVisionScheme())
    await act(async () => {})
    expect(result.current.scheme).toBeNull()
    expect(result.current.isLoaded).toBe(true)

    await act(async () => {
      result.current.setScheme('protanopia')
    })
    expect(result.current.scheme).toBe('protanopia')
    expect(await getStoredColorVisionScheme()).toBe('protanopia')

    await act(async () => {
      result.current.setScheme(null)
    })
    expect(result.current.scheme).toBeNull()
    expect(await getStoredColorVisionScheme()).toBeNull()
  })
})
