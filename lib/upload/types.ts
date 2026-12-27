import type { ProcessResult } from '@/lib/nmap_index'
import type { UploadBatchSummary } from '@/lib/upload_history'

export type UploadLogLevel = 'info' | 'error' | 'success'

export type UploadLogEntry = {
  id: string
  level: UploadLogLevel
  message: string
  /**
   * Код отказа, если он есть у ошибки (`AUTH_REQUIRED`, `PERMISSION_REQUIRED`,
   * `INDEX_CONFLICT`).
   *
   * По коду, а не по тексту: сообщение переводится и меняется, а «сессия
   * истекла» нужно отличать от сетевого сбоя одинаково в любом языке.
   */
  code?: string
}

export type ProcessedFileInput = {
  name: string
  result: ProcessResult
}

export type UploadResult = {
  ok: boolean
  logs: UploadLogEntry[]
  processedCount: number
  skippedCount: number
  /** Партия, записанная в локальную историю (только при успешной загрузке). */
  batch?: UploadBatchSummary
}

export type UploadFileResult = {
  name: string
  ok: boolean
  message?: string
}

export type UploadStatus = {
  level: UploadLogLevel
  message: string
  fileResults?: UploadFileResult[]
  /** Статус отката партии, а не загрузки файлов: у отчёта другой заголовок. */
  kind?: 'upload' | 'undo'
  /** Партия, записанная именно этой загрузкой: из неё отчёт берёт дату и число объектов. */
  batch?: UploadBatchSummary
}

export type UploadAuthResult = { ok: true } | { ok: false; message: string }

export type UndoUploadResult = {
  ok: boolean
  removedCount?: number
  batch?: UploadBatchSummary
  message?: string
  code?: 'AUTH_REQUIRED' | 'PERMISSION_REQUIRED' | 'INDEX_CONFLICT' | 'NO_BATCH' | 'FAILED'
}
