import type { ProcessResult } from '@/lib/nmap_index'

export type UploadLogLevel = 'info' | 'error' | 'success'

export type UploadLogEntry = {
  id: string
  level: UploadLogLevel
  message: string
  /**
   * Код отказа, если он есть у ошибки (`AUTH_REQUIRED`, `PERMISSION_REQUIRED`).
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
}

export type UploadAuthResult = { ok: true } | { ok: false; message: string }
