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

export type UploadGeometrySummary = {
  splitCount: number
  blockedCount: number
}

export type UploadResult = {
  ok: boolean
  logs: UploadLogEntry[]
  processedCount: number
  skippedCount: number
  /** Партия, записанная в локальную историю (только при успешной загрузке). */
  batch?: UploadBatchSummary
  /** Были ли уже объекты в Блокноте за эту дату до текущей загрузки. */
  appendedToExistingDate?: boolean
}

export type UploadFileResult = {
  name: string
  ok: boolean
  message?: string
}

export type UploadStatus = {
  level: UploadLogLevel
  message: string
  /** Код ошибки для контекстных действий в сводке (`AUTH_REQUIRED`, `PERMISSION_REQUIRED`). */
  code?: string
  fileResults?: UploadFileResult[]
  /** Статус отката партии, а не загрузки файлов: у отчёта другой заголовок. */
  kind?: 'upload' | 'undo'
  /** Партия, записанная именно этой загрузкой (или откаченная при `kind: 'undo'`). */
  batch?: UploadBatchSummary
  /** Сколько объектов удалено при откате партии (`kind: 'undo'`). */
  removedCount?: number
  /** Итог преобразования геометрии для загруженной партии (разбитые/пропущенные объекты). */
  geometrySummary?: UploadGeometrySummary
  /** Были ли уже записи на выбранную дату до загрузки (объекты дописаны, а не перезаписаны). */
  appendedToExistingDate?: boolean
}

export type UploadAuthResult = { ok: true } | { ok: false; message: string; code?: string }

export type UndoUploadResult = {
  ok: boolean
  removedCount?: number
  batch?: UploadBatchSummary
  message?: string
  code?: 'AUTH_REQUIRED' | 'PERMISSION_REQUIRED' | 'INDEX_CONFLICT' | 'NO_BATCH' | 'FAILED'
}
