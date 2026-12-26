// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import { useAreaMeasureButton } from '@/hooks/useAreaMeasureButton'
import { AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY } from '@/lib/area_measure/settings'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'

describe('useAreaMeasureButton', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
  })

  it('по умолчанию считает кнопку видимой', async () => {
    const { result } = renderHook(() => useAreaMeasureButton())
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.isLoaded).toBe(true)
    expect(result.current.isEnabled).toBe(true)
  })

  it('сохраняет выключенное состояние в хранилище', async () => {
    const { result } = renderHook(() => useAreaMeasureButton())
    await act(async () => {
      await Promise.resolve()
    })
    await act(async () => {
      result.current.setIsEnabled(false)
      await Promise.resolve()
    })
    expect(result.current.isEnabled).toBe(false)
    const stored = await browser.storage.local.get(AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY)
    expect(stored[AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY]).toBe(false)
  })
})
