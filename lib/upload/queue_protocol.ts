import type { UploadBatchSummary } from '@/lib/upload_history'
import type { UploadLogEntry, UploadStatus } from './types'

export const ENQUEUE_UPLOAD_JOB_ACTION = 'enqueueUploadJob' as const
export const GET_UPLOAD_JOB_ACTION = 'getUploadJob' as const
export const GET_UPLOAD_QUEUE_STATE_ACTION = 'getUploadQueueState' as const
export const CANCEL_UPLOAD_JOB_ACTION = 'cancelUploadJob' as const
export const ACKNOWLEDGE_UPLOAD_JOB_ACTION = 'acknowledgeUploadJob' as const

export type UploadJobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled'

export type UploadJobResult = {
  ok: boolean
  status: UploadStatus
  logs: UploadLogEntry[]
  batch?: UploadBatchSummary
}

export type UploadJobSnapshot = {
  id: string
  status: UploadJobStatus
  progress: number
  currentFileName: string | null
  rawDate: string
  fileNames: string[]
  createdAt: number
  updatedAt: number
  completedAt?: number
  acknowledged?: boolean
  result?: UploadJobResult
}

export type UploadQueueState = {
  active: UploadJobSnapshot | null
  lastResult: UploadJobSnapshot | null
}

export type EnqueueUploadJobResponse =
  | { ok: true; job: UploadJobSnapshot }
  | { ok: false; error?: string }

export type CancelUploadJobResponse = {
  ok: boolean
  job?: UploadJobSnapshot | null
}
