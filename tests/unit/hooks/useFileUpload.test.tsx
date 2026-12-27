// @vitest-environment happy-dom

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { useFileUpload } from '@/hooks/useFileUpload'
import {
  GET_LAST_UPLOAD_BATCH_ACTION,
  UNDO_LAST_UPLOAD_ACTION,
  type UploadBatchSummary,
} from '@/lib/upload_history'

vi.mock('@/hooks/useLocale', async () => {
  const { createTranslator } = await import('@/lib/i18n')
  return {
    useLocale: () => ({ locale: 'ru', t: createTranslator('ru') }),
  }
})

const batch: UploadBatchSummary = {
  batchId: 'batch-1',
  date: '2026-12-26',
  files: ['area.geojson'],
  objectCount: 2,
  createdAt: 100,
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useFileUpload: история и откат', () => {
  it('загружает последнюю партию при открытии и откатывает её по действию', async () => {
    let lastBatch: UploadBatchSummary | null = batch
    const sendMessage = vi
      .spyOn(browser.runtime, 'sendMessage')
      .mockImplementation((async (message: { action?: string }) => {
        if (message.action === GET_LAST_UPLOAD_BATCH_ACTION) {
          return { ok: true, batch: lastBatch }
        }
        if (message.action === UNDO_LAST_UPLOAD_ACTION) {
          lastBatch = null
          return {
            ok: true,
            removedCount: 2,
            message: 'Загрузка отменена: удалено объектов: 2',
          }
        }
        return undefined
      }) as never)

    const { result } = renderHook(() => useFileUpload())

    await waitFor(() => expect(result.current.lastBatch).toEqual(batch))
    expect(sendMessage).toHaveBeenCalledWith({ action: GET_LAST_UPLOAD_BATCH_ACTION })

    await act(async () => {
      await result.current.undoLastUpload()
    })

    expect(sendMessage).toHaveBeenCalledWith({
      action: UNDO_LAST_UPLOAD_ACTION,
      batchId: 'batch-1',
      locale: 'ru',
    })
    expect(result.current.uploadStatus).toEqual({
      level: 'success',
      kind: 'undo',
      message: 'Загрузка отменена: удалено объектов: 2',
    })
    await waitFor(() => expect(result.current.lastBatch).toBeNull())
  })
})
