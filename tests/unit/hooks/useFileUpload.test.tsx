// @vitest-environment happy-dom

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { useFileUpload } from '@/hooks/useFileUpload'
import {
  ACKNOWLEDGE_UPLOAD_JOB_ACTION,
  CANCEL_UPLOAD_JOB_ACTION,
  ENQUEUE_UPLOAD_JOB_ACTION,
  GET_UPLOAD_QUEUE_STATE_ACTION,
} from '@/lib/upload/queue_protocol'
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
      removedCount: 2,
    })
    await waitFor(() => expect(result.current.lastBatch).toBeNull())
  })
})

describe('useFileUpload: фоновая очередь загрузки', () => {
  it('подхватывает активное задание после открытия попапа и показывает его итог', async () => {
    let stateCalls = 0
    const sendMessage = vi
      .spyOn(browser.runtime, 'sendMessage')
      .mockImplementation((async (message: { action?: string }) => {
        if (message.action === GET_LAST_UPLOAD_BATCH_ACTION) return { ok: true, batch: null }
        if (message.action === GET_UPLOAD_QUEUE_STATE_ACTION) {
          stateCalls += 1
          if (stateCalls === 1) {
            return {
              active: {
                id: 'job-1',
                status: 'running',
                progress: 40,
                currentFileName: 'area.geojson',
                rawDate: '2026-12-27',
                fileNames: ['area.geojson'],
                createdAt: 1,
                updatedAt: 2,
              },
              lastResult: null,
            }
          }
          return {
            active: null,
            lastResult: {
              id: 'job-1',
              status: 'done',
              progress: 100,
              currentFileName: null,
              rawDate: '2026-12-27',
              fileNames: ['area.geojson'],
              createdAt: 1,
              updatedAt: 3,
              completedAt: 3,
              result: {
                ok: true,
                status: { level: 'success', message: 'Готово' },
                logs: [],
                batch,
              },
            },
          }
        }
        if (message.action === ACKNOWLEDGE_UPLOAD_JOB_ACTION) return { ok: true }
        return undefined
      }) as never)

    const { result } = renderHook(() => useFileUpload())

    await waitFor(() => expect(result.current.isUploading).toBe(true))
    expect(result.current.currentFileName).toBe('area.geojson')
    await waitFor(() => expect(result.current.isUploading).toBe(false), { timeout: 2000 })
    expect(result.current.uploadStatus).toEqual({
      level: 'success',
      message: 'Готово',
      batch,
    })
    expect(sendMessage).toHaveBeenCalledWith({
      action: ACKNOWLEDGE_UPLOAD_JOB_ACTION,
      jobId: 'job-1',
    })
  })

  it('двойной клик по «Загрузить» ставит в очередь только одно задание и умеет отменить его', async () => {
    let enqueueCalls = 0
    const queuedJob = {
      id: 'job-2',
      status: 'queued',
      progress: 0,
      currentFileName: null,
      rawDate: '2026-12-27',
      fileNames: ['area.geojson'],
      createdAt: 1,
      updatedAt: 1,
    }
    const sendMessage = vi
      .spyOn(browser.runtime, 'sendMessage')
      .mockImplementation((async (message: { action?: string }) => {
        if (message.action === GET_LAST_UPLOAD_BATCH_ACTION) return { ok: true, batch: null }
        if (message.action === GET_UPLOAD_QUEUE_STATE_ACTION) {
          return { active: null, lastResult: null }
        }
        if (message.action === 'ensureAuth') return { ok: true }
        if (message.action === ENQUEUE_UPLOAD_JOB_ACTION) {
          enqueueCalls += 1
          return { ok: true, job: { ...queuedJob, id: `job-${enqueueCalls + 1}` } }
        }
        if (message.action === CANCEL_UPLOAD_JOB_ACTION) {
          return {
            ok: true,
            job: {
              ...queuedJob,
              status: 'cancelled',
              completedAt: 2,
              result: {
                ok: false,
                status: { level: 'info', message: 'Загрузка отменена' },
                logs: [],
              },
            },
          }
        }
        if (message.action === ACKNOWLEDGE_UPLOAD_JOB_ACTION) return { ok: true }
        return undefined
      }) as never)

    const file = new File(['{}'], 'area.geojson', { type: 'application/geo+json' })
    const { result } = renderHook(() => useFileUpload())

    await act(async () => {
      const first = result.current.performUpload({ files: [file], date: '27-12-2026' })
      const second = result.current.performUpload({ files: [file], date: '27-12-2026' })
      await Promise.all([first, second])
    })

    await waitFor(() => expect(result.current.isUploading).toBe(true))
    const enqueues = sendMessage.mock.calls.filter(
      ([message]) => (message as { action?: string }).action === ENQUEUE_UPLOAD_JOB_ACTION,
    )
    expect(enqueueCalls).toBe(1)
    expect(enqueues).toHaveLength(1)
    const payload = enqueues[0]?.[0] as unknown as {
      jobId: string
      rawDate: string
      fileNames: string[]
      dedupeKey: string
    }
    expect(payload.rawDate).toBe('2026-12-27')
    expect(payload.fileNames).toEqual(['area.geojson'])
    expect(payload.dedupeKey).toContain('2026-12-27')

    await act(async () => {
      result.current.cancelUpload()
    })
    await waitFor(() => expect(result.current.isUploading).toBe(false))
    expect(result.current.uploadStatus).toEqual({
      level: 'info',
      message: 'Загрузка отменена',
    })
    expect(sendMessage).toHaveBeenCalledWith({
      action: CANCEL_UPLOAD_JOB_ACTION,
      jobId: 'job-2',
    })
  })
})
