import { browser } from 'wxt/browser'
import type { CrsSelection } from '@/lib/crs'
import type { Locale } from '@/lib/i18n'
import type { UploadJobSnapshot } from './queue_protocol'

export type QueuedUploadFile = {
  name: string
  file: File
  crs?: CrsSelection
}

export type StoredUploadJob = UploadJobSnapshot & {
  locale: Locale
  dedupeKey: string
}

export type UploadQueueStore = {
  saveFiles(jobId: string, files: QueuedUploadFile[]): Promise<void>
  loadFiles(jobId: string): Promise<QueuedUploadFile[]>
  deleteFiles(jobId: string): Promise<void>
  saveJob(job: StoredUploadJob): Promise<void>
  getJob(jobId: string): Promise<StoredUploadJob | null>
  listJobs(): Promise<StoredUploadJob[]>
  deleteJob(jobId: string): Promise<void>
}

export const UPLOAD_QUEUE_JOBS_STORAGE_KEY = 'yamapper.upload_queue_jobs.v1'
const MAX_STORED_JOBS = 20

const IDB_NAME = 'yamapper-upload-queue'
const IDB_STORE = 'files'

const memoryFiles = new Map<string, QueuedUploadFile[]>()
let databasePromise: Promise<IDBDatabase | null> | null = null

const openDatabase = (): Promise<IDBDatabase | null> => {
  if (databasePromise) return databasePromise
  if (typeof indexedDB === 'undefined') {
    databasePromise = Promise.resolve(null)
    return databasePromise
  }

  databasePromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, 1)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE)
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return databasePromise
}

const withFileStore = async <T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> => {
  const db = await openDatabase()
  if (!db) return null
  return new Promise<T | null>((resolve) => {
    let result: T | null = null
    let settled = false
    const finish = (value: T | null): void => {
      if (settled) return
      settled = true
      resolve(value)
    }
    try {
      const transaction = db.transaction(IDB_STORE, mode)
      const request = action(transaction.objectStore(IDB_STORE))
      request.onsuccess = () => {
        result = request.result
      }
      request.onerror = () => finish(null)
      transaction.oncomplete = () => finish(result)
      transaction.onerror = () => finish(null)
      transaction.onabort = () => finish(null)
    } catch {
      finish(null)
    }
  })
}

const isQueuedFile = (value: unknown): value is QueuedUploadFile => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return typeof record.name === 'string' && record.file !== undefined
}

const isStoredJob = (value: unknown): value is StoredUploadJob => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    typeof record.status === 'string' &&
    typeof record.rawDate === 'string' &&
    typeof record.locale === 'string' &&
    typeof record.dedupeKey === 'string' &&
    Array.isArray(record.fileNames)
  )
}

let jobsWriteChain: Promise<void> = Promise.resolve()

const readRawJobs = async (): Promise<StoredUploadJob[]> => {
  try {
    const stored = await browser.storage.local.get(UPLOAD_QUEUE_JOBS_STORAGE_KEY)
    const raw = stored[UPLOAD_QUEUE_JOBS_STORAGE_KEY]
    if (!Array.isArray(raw)) return []
    return raw.filter(isStoredJob)
  } catch {
    return []
  }
}

const mutateJobs = <T>(
  mutate: (jobs: StoredUploadJob[]) => { jobs: StoredUploadJob[]; result: T },
): Promise<T> => {
  const next = jobsWriteChain.then(async () => {
    const current = await readRawJobs()
    const { jobs, result } = mutate(current)
    await browser.storage.local.set({
      [UPLOAD_QUEUE_JOBS_STORAGE_KEY]: jobs.slice(0, MAX_STORED_JOBS),
    })
    return result
  })
  jobsWriteChain = next.then(
    () => undefined,
    () => undefined,
  )
  return next
}

export const createDefaultUploadQueueStore = (): UploadQueueStore => ({
  async saveFiles(jobId, files) {
    const db = await openDatabase()
    if (db) {
      const saved = await withFileStore<IDBValidKey>('readwrite', (store) =>
        store.put(files, jobId),
      )
      if (saved === null) {
        throw new Error('Не удалось сохранить файлы загрузки в очередь')
      }
    }
    memoryFiles.set(jobId, files)
  },
  async loadFiles(jobId) {
    const fromDb = await withFileStore<QueuedUploadFile[]>('readonly', (store) => store.get(jobId))
    if (Array.isArray(fromDb) && fromDb.every(isQueuedFile)) return fromDb
    return memoryFiles.get(jobId) ?? []
  },
  async deleteFiles(jobId) {
    memoryFiles.delete(jobId)
    await withFileStore('readwrite', (store) => store.delete(jobId))
  },
  async saveJob(job) {
    await mutateJobs((jobs) => {
      const withoutSame = jobs.filter((entry) => entry.id !== job.id)
      return { jobs: [job, ...withoutSame], result: undefined }
    })
  },
  async getJob(jobId) {
    const jobs = await readRawJobs()
    return jobs.find((job) => job.id === jobId) ?? null
  },
  async listJobs() {
    return readRawJobs()
  },
  async deleteJob(jobId) {
    await mutateJobs((jobs) => ({
      jobs: jobs.filter((job) => job.id !== jobId),
      result: undefined,
    }))
  },
})

export const defaultUploadQueueStore = createDefaultUploadQueueStore()

/** Сохраняет выбранные файлы в общее для попапа и фона хранилище. */
export const saveUploadJobFiles = async (
  jobId: string,
  files: QueuedUploadFile[],
): Promise<void> => {
  await defaultUploadQueueStore.saveFiles(jobId, files)
}

/** Удаляет файлы задания, если оно не попало в очередь или уже завершилось. */
export const deleteUploadJobFiles = async (jobId: string): Promise<void> => {
  await defaultUploadQueueStore.deleteFiles(jobId)
}
