import { browser } from 'wxt/browser'

export const GET_LAST_UPLOAD_BATCH_ACTION = 'getLastUploadBatch' as const
export const UNDO_LAST_UPLOAD_ACTION = 'undoLastUpload' as const

export const UPLOAD_HISTORY_STORAGE_KEY = 'yamapper.upload_history.v1'
const MAX_HISTORY_ENTRIES = 20

export type UploadBatchRecord = {
  batchId: string
  /** ISO-дата записи Блокнота (`YYYY-MM-DD`) или пустая строка. */
  date: string
  files: string[]
  objectCount: number
  /** Ключи объектов, добавленных этой партией. */
  objectIds: string[]
  createdAt: number
  backupPath: string
  undoneAt?: number
}

export type UploadBatchSummary = {
  batchId: string
  date: string
  files: string[]
  objectCount: number
  createdAt: number
}

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const isBatchRecord = (value: unknown): value is UploadBatchRecord => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.batchId === 'string' &&
    typeof record.date === 'string' &&
    isStringArray(record.files) &&
    typeof record.objectCount === 'number' &&
    isStringArray(record.objectIds) &&
    typeof record.createdAt === 'number' &&
    typeof record.backupPath === 'string' &&
    (record.undoneAt === undefined || typeof record.undoneAt === 'number')
  )
}

export const toUploadBatchSummary = (record: UploadBatchRecord): UploadBatchSummary => ({
  batchId: record.batchId,
  date: record.date,
  files: [...record.files],
  objectCount: record.objectCount,
  createdAt: record.createdAt,
})

export const readUploadHistory = async (): Promise<UploadBatchRecord[]> => {
  try {
    const stored = await browser.storage.local.get(UPLOAD_HISTORY_STORAGE_KEY)
    const raw = stored[UPLOAD_HISTORY_STORAGE_KEY]
    if (!Array.isArray(raw)) return []
    return raw.filter(isBatchRecord)
  } catch {
    return []
  }
}

const writeUploadHistory = async (records: UploadBatchRecord[]): Promise<void> => {
  await browser.storage.local.set({
    [UPLOAD_HISTORY_STORAGE_KEY]: records.slice(0, MAX_HISTORY_ENTRIES),
  })
}

export const saveUploadBatch = async (record: UploadBatchRecord): Promise<void> => {
  const history = await readUploadHistory()
  const withoutSame = history.filter((entry) => entry.batchId !== record.batchId)
  await writeUploadHistory([record, ...withoutSame])
}

export const findUploadBatch = async (batchId: string): Promise<UploadBatchRecord | null> => {
  const history = await readUploadHistory()
  return history.find((entry) => entry.batchId === batchId) ?? null
}

/** Последняя загрузка, которую ещё можно откатить. */
export const getLastUndoableBatch = async (): Promise<UploadBatchRecord | null> => {
  const history = await readUploadHistory()
  return history.find((entry) => entry.undoneAt === undefined) ?? null
}

export const markUploadBatchUndone = async (
  batchId: string,
  undoneAt: number = Date.now(),
): Promise<UploadBatchRecord | null> => {
  const history = await readUploadHistory()
  let updated: UploadBatchRecord | null = null
  const next = history.map((entry) => {
    if (entry.batchId !== batchId) return entry
    updated = { ...entry, undoneAt }
    return updated
  })
  if (updated) {
    await writeUploadHistory(next)
  }
  return updated
}
