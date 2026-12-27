import { describe, expect, it, vi } from 'vitest'
import type { UploadPipelineResult } from '@/lib/upload/pipeline'
import { createUploadQueueService } from '@/lib/upload/queue_service'
import type { StoredUploadJob, UploadQueueStore } from '@/lib/upload/queue_store'

const createMemoryStore = () => {
  const jobs = new Map<string, StoredUploadJob>()
  const files = new Map<string, Array<{ name: string; file: File }>>()
  const store: UploadQueueStore = {
    async saveFiles(jobId, entries) {
      files.set(jobId, entries)
    },
    async loadFiles(jobId) {
      return (files.get(jobId) ?? []) as never
    },
    async deleteFiles(jobId) {
      files.delete(jobId)
    },
    async saveJob(job) {
      jobs.set(job.id, job)
    },
    async getJob(jobId) {
      return jobs.get(jobId) ?? null
    },
    async listJobs() {
      return [...jobs.values()]
    },
    async deleteJob(jobId) {
      jobs.delete(jobId)
    },
  }
  return { store, jobs, files }
}

const makeFile = (name: string): File => new File(['{}'], name)

const okResult = (): UploadPipelineResult => ({
  ok: true,
  status: { level: 'success', message: 'Загрузка завершена' },
  logs: [],
  batch: {
    batchId: 'batch-1',
    date: '2026-12-27',
    files: ['a.geojson'],
    objectCount: 1,
    createdAt: 1,
  },
})

const createService = ({
  store,
  executePipeline,
  now,
  dedupeWindowMs,
}: {
  store: UploadQueueStore
  executePipeline: ReturnType<typeof vi.fn>
  now?: () => number
  dedupeWindowMs?: number
}) =>
  createUploadQueueService({
    store,
    executePipeline: executePipeline as never,
    uploadProcessedFiles: vi.fn(),
    reloadAfterUpload: vi.fn(async () => {}),
    getReloadPreference: vi.fn(async () => false),
    invalidateCache: vi.fn(),
    expireSession: vi.fn(async () => {}),
    startKeepAlive: () => () => {},
    now,
    dedupeWindowMs,
  })

describe('upload_queue_service: фоновая очередь', () => {
  it('выполняет задание в фоне и сохраняет результат для попапа', async () => {
    const { store, files } = createMemoryStore()
    const file = makeFile('a.geojson')
    await store.saveFiles('job-1', [{ name: 'a.geojson', file }])
    const executePipeline = vi.fn(async () => okResult())
    const service = createService({ store, executePipeline })

    const response = await service.enqueue({
      jobId: 'job-1',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'date|a.geojson:2:0',
      fileNames: ['a.geojson'],
    })

    expect(response.ok).toBe(true)
    if (response.ok) expect(response.job.status).toBe('queued')

    await service.waitForIdle()
    const state = await service.getState()
    expect(state.active).toBeNull()
    expect(state.lastResult?.id).toBe('job-1')
    expect(state.lastResult?.status).toBe('done')
    expect(state.lastResult?.result?.ok).toBe(true)
    expect(state.lastResult?.result?.batch?.batchId).toBe('batch-1')
    expect(files.has('job-1')).toBe(false)
    expect(executePipeline).toHaveBeenCalledTimes(1)
  })

  it('двойная постановка одинаковой загрузки возвращает то же задание и не дублирует работу', async () => {
    const { store, files } = createMemoryStore()
    const file = makeFile('a.geojson')
    await store.saveFiles('job-1', [{ name: 'a.geojson', file }])
    await store.saveFiles('job-2', [{ name: 'a.geojson', file }])
    let finishPipeline: ((result: UploadPipelineResult) => void) | undefined
    const executePipeline = vi.fn(
      () =>
        new Promise<UploadPipelineResult>((resolve) => {
          finishPipeline = resolve
        }),
    )
    const service = createService({ store, executePipeline })

    const first = await service.enqueue({
      jobId: 'job-1',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'same-files',
      fileNames: ['a.geojson'],
    })
    await vi.waitFor(() => expect(executePipeline).toHaveBeenCalledTimes(1))
    const second = await service.enqueue({
      jobId: 'job-2',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'same-files',
      fileNames: ['a.geojson'],
    })

    expect(first.ok && second.ok).toBe(true)
    if (first.ok && second.ok) expect(second.job.id).toBe('job-1')
    expect(files.has('job-2')).toBe(false)
    expect(executePipeline).toHaveBeenCalledTimes(1)

    finishPipeline?.(okResult())
    await service.waitForIdle()
    const state = await service.getState()
    expect(state.lastResult?.id).toBe('job-1')
  })

  it('не повторяет только что завершённую загрузку с тем же набором файлов', async () => {
    const { store } = createMemoryStore()
    let currentTime = 1000
    await store.saveFiles('job-1', [{ name: 'a.geojson', file: makeFile('a.geojson') }])
    const executePipeline = vi.fn(async () => okResult())
    const service = createService({
      store,
      executePipeline,
      now: () => currentTime,
      dedupeWindowMs: 10_000,
    })

    await service.enqueue({
      jobId: 'job-1',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'same-files',
      fileNames: ['a.geojson'],
    })
    await service.waitForIdle()

    currentTime += 1000
    const repeated = await service.enqueue({
      jobId: 'job-2',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'same-files',
      fileNames: ['a.geojson'],
    })
    expect(repeated.ok).toBe(true)
    if (repeated.ok) expect(repeated.job.id).toBe('job-1')
    expect(executePipeline).toHaveBeenCalledTimes(1)

    currentTime += 20_000
    await store.saveFiles('job-3', [{ name: 'a.geojson', file: makeFile('a.geojson') }])
    const later = await service.enqueue({
      jobId: 'job-3',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'same-files',
      fileNames: ['a.geojson'],
    })
    expect(later.ok).toBe(true)
    if (later.ok) expect(later.job.id).toBe('job-3')
    await service.waitForIdle()
    expect(executePipeline).toHaveBeenCalledTimes(2)
  })

  it('не считает упавшую загрузку дублем и позволяет повторить её с тем же набором файлов', async () => {
    const { store } = createMemoryStore()
    await store.saveFiles('job-1', [{ name: 'a.geojson', file: makeFile('a.geojson') }])
    await store.saveFiles('job-2', [{ name: 'a.geojson', file: makeFile('a.geojson') }])
    const failedResult: UploadPipelineResult = {
      ok: false,
      status: { level: 'error', message: 'Ошибка загрузки' },
      logs: [],
    }
    const executePipeline = vi
      .fn()
      .mockResolvedValueOnce(failedResult)
      .mockResolvedValueOnce(okResult())
    const service = createService({ store, executePipeline })

    await service.enqueue({
      jobId: 'job-1',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'same-files',
      fileNames: ['a.geojson'],
    })
    await service.waitForIdle()
    expect((await service.getState()).lastResult?.status).toBe('failed')

    const retried = await service.enqueue({
      jobId: 'job-2',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'same-files',
      fileNames: ['a.geojson'],
    })
    expect(retried.ok).toBe(true)
    if (retried.ok) expect(retried.job.id).toBe('job-2')
    await service.waitForIdle()
    expect(executePipeline).toHaveBeenCalledTimes(2)
    expect((await service.getState()).lastResult?.status).toBe('done')
  })

  it('отменяет активное задание, прерывает пайплайн и сохраняет отменённый итог', async () => {
    const { store, files } = createMemoryStore()
    await store.saveFiles('job-1', [{ name: 'a.geojson', file: makeFile('a.geojson') }])
    let signal: AbortSignal | undefined
    const executePipeline = vi.fn((input: { signal?: AbortSignal }) => {
      signal = input.signal
      return new Promise<UploadPipelineResult>((resolve) => {
        input.signal?.addEventListener('abort', () => {
          resolve({
            ok: false,
            status: { level: 'info', message: 'Загрузка отменена' },
            logs: [],
          })
        })
      })
    })
    const service = createService({ store, executePipeline })

    await service.enqueue({
      jobId: 'job-1',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'k',
      fileNames: ['a.geojson'],
    })
    await vi.waitFor(() => expect(executePipeline).toHaveBeenCalledTimes(1))

    const cancelled = await service.cancel('job-1')
    expect(cancelled.ok).toBe(true)
    expect(cancelled.job?.status).toBe('cancelled')
    expect(signal?.aborted).toBe(true)
    expect(files.has('job-1')).toBe(false)

    await service.waitForIdle()
    const state = await service.getState()
    expect(state.active).toBeNull()
    expect(state.lastResult?.status).toBe('cancelled')
    expect(state.lastResult?.result?.status.level).toBe('info')
  })

  it('не отменяет задание, когда уже началась запись на Диск', async () => {
    const { store } = createMemoryStore()
    await store.saveFiles('job-1', [{ name: 'a.geojson', file: makeFile('a.geojson') }])
    let finishPipeline: ((result: UploadPipelineResult) => void) | undefined
    const executePipeline = vi.fn(
      (input: { onProgress?: (percent: number) => void }) =>
        new Promise<UploadPipelineResult>((resolve) => {
          input.onProgress?.(60)
          finishPipeline = resolve
        }),
    )
    const service = createService({ store, executePipeline })

    await service.enqueue({
      jobId: 'job-1',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'k',
      fileNames: ['a.geojson'],
    })
    await vi.waitFor(() => expect(executePipeline).toHaveBeenCalledTimes(1))
    await vi.waitFor(async () => {
      const state = await service.getState()
      expect(state.active?.progress).toBe(60)
    })

    const cancelled = await service.cancel('job-1')
    expect(cancelled.ok).toBe(false)
    expect(cancelled.job?.status).toBe('running')

    finishPipeline?.(okResult())
    await service.waitForIdle()
    expect((await service.getState()).lastResult?.status).toBe('done')
  })

  it('возобновляет прерванное задание после перезапуска фона', async () => {
    const { store } = createMemoryStore()
    await store.saveFiles('job-1', [{ name: 'a.geojson', file: makeFile('a.geojson') }])
    await store.saveJob({
      id: 'job-1',
      status: 'running',
      progress: 42,
      currentFileName: 'a.geojson',
      rawDate: '2026-12-27',
      fileNames: ['a.geojson'],
      createdAt: 1,
      updatedAt: 2,
      acknowledged: false,
      locale: 'ru',
      dedupeKey: 'k',
    })
    const executePipeline = vi.fn(async () => okResult())
    const service = createService({ store, executePipeline })

    await service.init()
    await service.waitForIdle()

    expect(executePipeline).toHaveBeenCalledTimes(1)
    const state = await service.getState()
    expect(state.lastResult?.status).toBe('done')
  })

  it('подтверждение результата скрывает его из состояния очереди', async () => {
    const { store } = createMemoryStore()
    await store.saveFiles('job-1', [{ name: 'a.geojson', file: makeFile('a.geojson') }])
    const service = createService({
      store,
      executePipeline: vi.fn(async () => okResult()),
    })

    await service.enqueue({
      jobId: 'job-1',
      rawDate: '2026-12-27',
      locale: 'ru',
      dedupeKey: 'k',
      fileNames: ['a.geojson'],
    })
    await service.waitForIdle()
    expect((await service.getState()).lastResult?.id).toBe('job-1')

    await service.acknowledge('job-1')
    expect((await service.getState()).lastResult).toBeNull()
  })
})
