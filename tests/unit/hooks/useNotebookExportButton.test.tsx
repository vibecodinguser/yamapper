// @vitest-environment happy-dom

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { useNotebookExportButton } from '@/hooks/useNotebookExportButton'
import {
  getStoredNotebookExportButtonEnabled,
  NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY,
} from '@/lib/notebook_export/button'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useNotebookExportButton', () => {
  it('по умолчанию выключен и сохраняет включение в storage', async () => {
    await browser.storage.local.clear()
    const sendMessage = vi
      .spyOn(browser.runtime, 'sendMessage')
      .mockResolvedValue(undefined as never)

    const { result } = renderHook(() => useNotebookExportButton())

    await waitFor(() => expect(result.current.isLoaded).toBe(true))
    expect(result.current.isEnabled).toBe(false)

    await act(async () => {
      result.current.setIsEnabled(true)
    })

    await waitFor(() => expect(result.current.isEnabled).toBe(true))
    expect(await getStoredNotebookExportButtonEnabled()).toBe(true)
    const stored = await browser.storage.local.get(NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY)
    expect(stored[NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY]).toBe(true)
    expect(sendMessage).toHaveBeenCalledWith({ action: 'refreshGoToMenu' })
  })
})
