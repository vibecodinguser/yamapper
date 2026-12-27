import { browser } from 'wxt/browser'
import type { CrsSelection } from '@/lib/crs'
import { createTranslator, type Locale } from '@/lib/i18n'
import { invalidateOccupiedDatesCache } from '@/lib/occupied_dates_cache'
import { resolveReloadAfterUploadPreference } from '@/lib/reload_after_upload'
import { reloadMapEditorTabs } from '@/lib/reload_editor_page'
import { clearAuth } from '@/lib/yandex/client'
import { executeUploadPipeline, type UploadPipelineResult } from './pipeline'
import { UPLOAD_PROGRESS } from './progress'
import type {
  CancelUploadJobResponse,
  EnqueueUploadJobResponse,
  UploadJobResult,
  UploadJobSnapshot,
  UploadQueueState,
} from './queue_protocol'
import {
  defaultUploadQueueStore,
  type QueuedUploadFile,
  type StoredUploadJob,
  type UploadQueueStore,
} from './queue_store'
import type { ProcessedFileInput, UploadResult } from './types'
import { uploadProcessedFilesToYandexDisk } from './yandex_upload'

const RECENT_DEDUPE_WINDOW_MS = 10_000
const KEEP_ALIVE_INTERVAL_MS = 20_000

export type UploadQueueServiceDeps = {
  store?: UploadQueueStore
  executePipeline?: typeof executeUploadPipeline
  uploadProcessedFiles?: (input: {
    processed: ProcessedFileInput[]
    targetDate?: string
    locale: Locale
  }) => Promise<UploadResult>
  reloadAfterUpload?: (input: { reloadAfterUpload: boolean; uploadOk?: boolean }) => Promise<void>
  getReloadPreference?: () => Promise<boolean>
  invalidateCache?: () => void
  expireSession?: () => Promise<void>
  now?: () => number
  dedupeWindowMs?: number
  startKeepAlive?: () => () => void
}

export type EnqueueUploadJobInput = {
  jobId: string
  rawDate: string
  locale: Locale
  dedupeKey: string
  fileNames: string[]
}

const startBackgroundKeepAlive = (): (() => void) => {
  if (typeof setInterval === 'undefined') return () => {}
  const runtime = browser.runtime as typeof browser.runtime & {
    getPlatformInfo?: () => Promise<unknown>
  }
  if (typeof runtime.getPlatformInfo !== 'function') return () => {}
  const timer = setInterval(() => {
    void runtime.getPlatformInfo?.().catch(() => {})
  }, KEEP_ALIVE_INTERVAL_MS)
  return () => clearInterval(timer)
}

const toSnapshot = (job: StoredUploadJob): UploadJobSnapshot => ({
  id: job.id,
  status: job.status,
  progress: job.progress,
  currentFileName: job.currentFileName,
  rawDate: job.rawDate,
  fileNames: [...job.fileNames],
  createdAt: job.createdAt,
  updatedAt: job.updatedAt,
  completedAt: job.completedAt,
  acknowledged: job.acknowledged,
  result: job.result,
})

const isTerminalStatus = (status: StoredUploadJob['status']): boolean =>
  status === 'done' || status === 'failed' || status === 'cancelled'

const cloneJob = (job: StoredUploadJob): StoredUploadJob => ({
  ...job,
  fileNames: [...job.fileNames],
  result: job.result,
})

export const createUploadQueueService = (deps: UploadQueueServiceDeps = {}) => {
  const store = deps.store ?? defaultUploadQueueStore
  const executePipeline = deps.executePipeline ?? executeUploadPipeline
  const uploadProcessedFiles =
    deps.uploadProcessedFiles ??
    (({ processed, targetDate, locale }) =>
      uploadProcessedFilesToYandexDisk({ files: processed, targetDate, locale }))
  const reloadAfterUpload =
    deps.reloadAfterUpload ??
    (async ({ reloadAfterUpload: shouldReload, uploadOk }) => {
      if (shouldReload && uploadOk === true) {
        await reloadMapEditorTabs()
      }
    })
  const getReloadPreference = deps.getReloadPreference ?? resolveReloadAfterUploadPreference
  const invalidateCache = deps.invalidateCache ?? invalidateOccupiedDatesCache
  const expireSession = deps.expireSession ?? (async () => clearAuth({ explicit: true }))
  const now = deps.now ?? Date.now
  const dedupeWindowMs = deps.dedupeWindowMs ?? RECENT_DEDUPE_WINDOW_MS
  const startKeepAlive = deps.startKeepAlive ?? startBackgroundKeepAlive

  const jobs = new Map<string, StoredUploadJob>()
  let loadPromise: Promise<void> | null = null
  let processing = false
  let processingPromise: Promise<void> = Promise.resolve()
  let activeJobId: string | null = null
  let activeAbort: AbortController | null = null

  const persistJob = async (job: StoredUploadJob): Promise<void> => {
    await store.saveJob(cloneJob(job))
  }

  const findNextQueued = (): StoredUploadJob | null => {
    let next: StoredUploadJob | null = null
    for (const job of jobs.values()) {
      if (job.status !== 'queued') continue
      if (!next || job.createdAt < next.createdAt) next = job
    }
    return next
  }

  const findDedupeMatch = (dedupeKey: string): StoredUploadJob | null => {
    const currentTime = now()
    for (const job of jobs.values()) {
      if (job.dedupeKey !== dedupeKey) continue
      if (job.status === 'queued' || job.status === 'running') return job
      if (
        job.status === 'done' &&
        job.completedAt !== undefined &&
        currentTime - job.completedAt <= dedupeWindowMs
      ) {
        return job
      }
    }
    return null
  }

  const runJob = async (job: StoredUploadJob): Promise<void> => {
    job.status = 'running'
    job.progress = 0
    job.currentFileName = null
    job.updatedAt = now()
    activeJobId = job.id
    const controller = new AbortController()
    activeAbort = controller
    await persistJob(job)
    const stopKeepAlive = startKeepAlive()
    const currentStatus = (): StoredUploadJob['status'] => job.status

    let result: UploadPipelineResult
    try {
      const queuedFiles: QueuedUploadFile[] = await store.loadFiles(job.id)
      const t = createTranslator(job.locale)
      if (queuedFiles.length === 0) {
        const message = t('upload.noDataToUpload')
        result = {
          ok: false,
          status: { level: 'error', message },
          logs: [{ id: crypto.randomUUID(), level: 'error', message }],
        }
      } else {
        const crsByFile = new Map<File, CrsSelection>()
        for (const entry of queuedFiles) {
          if (entry.crs) crsByFile.set(entry.file, entry.crs)
        }
        result = await executePipeline({
          files: queuedFiles.map((entry) => entry.file),
          crsByFile,
          rawDate: job.rawDate,
          signal: controller.signal,
          onProgress: (percent) => {
            if (job.status !== 'running') return
            job.progress = percent
            job.updatedAt = now()
          },
          onCurrentFileChange: (fileName) => {
            if (job.status !== 'running') return
            job.currentFileName = fileName
            job.updatedAt = now()
            void persistJob(job).catch(() => {})
          },
          deps: {
            ensureAuth: async () => ({ ok: true }),
            uploadProcessedFiles: async ({ processed, targetDate }) =>
              uploadProcessedFiles({ processed, targetDate, locale: job.locale }),
            invalidateCache,
            triggerReload: reloadAfterUpload,
            getReloadPreference,
            expireSession,
            t,
          },
        })
      }
    } catch (error: unknown) {
      if (currentStatus() === 'cancelled') {
        const t = createTranslator(job.locale)
        result = {
          ok: false,
          status: { level: 'info', message: t('upload.cancelled') },
          logs: [],
        }
      } else {
        const t = createTranslator(job.locale)
        const message = error instanceof Error ? error.message : t('upload.uploadError')
        result = {
          ok: false,
          status: { level: 'error', message },
          logs: [{ id: crypto.randomUUID(), level: 'error', message }],
        }
      }
    } finally {
      stopKeepAlive()
    }

    try {
      if (currentStatus() !== 'cancelled') {
        const completedAt = now()
        job.status = result.ok ? 'done' : 'failed'
        job.progress = 100
        job.currentFileName = null
        job.updatedAt = completedAt
        job.completedAt = completedAt
        job.result = {
          ok: result.ok,
          status: result.status,
          logs: result.logs,
          batch: result.batch,
        }
        await persistJob(job)
      }
    } finally {
      activeJobId = null
      activeAbort = null
      await store.deleteFiles(job.id).catch(() => {})
    }
  }

  const startProcessing = (): void => {
    if (processing) return
    processing = true
    processingPromise = (async () => {
      try {
        while (true) {
          const next = findNextQueued()
          if (!next) break
          try {
            await runJob(next)
          } catch (error: unknown) {
            console.warn('[yamapper] upload queue job failed:', error)
          }
        }
      } finally {
        processing = false
      }
    })()
    void processingPromise
  }

  const ensureLoaded = async (): Promise<void> => {
    if (!loadPromise) {
      loadPromise = (async () => {
        const stored = await store.listJobs()
        for (const job of stored) {
          if (job.status === 'running') {
            job.status = 'queued'
            job.progress = 0
            job.currentFileName = null
            job.updatedAt = now()
            await persistJob(job)
          }
          jobs.set(job.id, job)
        }
      })()
    }
    await loadPromise
  }

  const init = async (): Promise<void> => {
    await ensureLoaded()
    startProcessing()
  }

  const enqueue = async (input: EnqueueUploadJobInput): Promise<EnqueueUploadJobResponse> => {
    await ensureLoaded()
    const jobId = input.jobId.trim()
    if (!jobId) return { ok: false, error: 'Пустой идентификатор задания' }

    const existing = findDedupeMatch(input.dedupeKey)
    if (existing) {
      await store.deleteFiles(jobId)
      return { ok: true, job: toSnapshot(existing) }
    }

    const createdAt = now()
    const job: StoredUploadJob = {
      id: jobId,
      status: 'queued',
      progress: 0,
      currentFileName: null,
      rawDate: input.rawDate,
      fileNames: [...input.fileNames],
      createdAt,
      updatedAt: createdAt,
      acknowledged: false,
      locale: input.locale,
      dedupeKey: input.dedupeKey,
    }
    jobs.set(job.id, job)
    await persistJob(job)
    const snapshot = toSnapshot(job)
    startProcessing()
    return { ok: true, job: snapshot }
  }

  const getState = async (): Promise<UploadQueueState> => {
    await ensureLoaded()
    let active: StoredUploadJob | null = null
    if (activeJobId) {
      const current = jobs.get(activeJobId)
      if (current?.status === 'running') active = current
    }
    if (!active && !activeJobId) {
      active = findNextQueued()
    }

    let lastResult: StoredUploadJob | null = null
    for (const job of jobs.values()) {
      if (!isTerminalStatus(job.status) || job.acknowledged) continue
      if (!lastResult) {
        lastResult = job
        continue
      }
      const jobTime = job.completedAt ?? job.updatedAt
      const lastTime = lastResult.completedAt ?? lastResult.updatedAt
      if (jobTime >= lastTime) lastResult = job
    }

    return {
      active: active ? toSnapshot(active) : null,
      lastResult: lastResult ? toSnapshot(lastResult) : null,
    }
  }

  const getJob = async (jobId: string): Promise<UploadJobSnapshot | null> => {
    await ensureLoaded()
    const job = jobs.get(jobId)
    return job ? toSnapshot(job) : null
  }

  const cancel = async (jobId?: string): Promise<CancelUploadJobResponse> => {
    await ensureLoaded()
    let target: StoredUploadJob | null = null
    if (jobId) {
      target = jobs.get(jobId) ?? null
    } else if (activeJobId) {
      target = jobs.get(activeJobId) ?? null
    } else {
      target = findNextQueued()
    }
    if (!target) return { ok: false, job: null }
    if (isTerminalStatus(target.status)) {
      return { ok: false, job: toSnapshot(target) }
    }
    // После начала записи на Диск отменять нельзя: index.json уже меняется
    // атомарно, и обрыв посередине дал бы недостоверный итог.
    if (target.status === 'running' && target.progress >= UPLOAD_PROGRESS.uploadStart) {
      return { ok: false, job: toSnapshot(target) }
    }

    const completedAt = now()
    const t = createTranslator(target.locale)
    const cancelledResult: UploadJobResult = {
      ok: false,
      status: { level: 'info', message: t('upload.cancelled') },
      logs: [],
    }
    target.status = 'cancelled'
    target.currentFileName = null
    target.completedAt = completedAt
    target.updatedAt = completedAt
    target.result = cancelledResult
    await persistJob(target)
    await store.deleteFiles(target.id)
    if (activeJobId === target.id) {
      activeAbort?.abort()
    }
    return { ok: true, job: toSnapshot(target) }
  }

  const acknowledge = async (jobId: string): Promise<void> => {
    await ensureLoaded()
    const job = jobs.get(jobId)
    if (!job || job.acknowledged) return
    job.acknowledged = true
    job.updatedAt = now()
    await persistJob(job)
  }

  const waitForIdle = async (): Promise<void> => {
    await ensureLoaded()
    while (processing) {
      await processingPromise
    }
  }

  return {
    init,
    enqueue,
    getState,
    getJob,
    cancel,
    acknowledge,
    waitForIdle,
  }
}

export const uploadQueueService = createUploadQueueService()
