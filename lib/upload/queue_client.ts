import { browser } from 'wxt/browser'
import type { Locale } from '@/lib/i18n'
import {
  ACKNOWLEDGE_UPLOAD_JOB_ACTION,
  CANCEL_UPLOAD_JOB_ACTION,
  type CancelUploadJobResponse,
  ENQUEUE_UPLOAD_JOB_ACTION,
  type EnqueueUploadJobResponse,
  GET_UPLOAD_JOB_ACTION,
  GET_UPLOAD_QUEUE_STATE_ACTION,
  type UploadJobSnapshot,
  type UploadQueueState,
} from './queue_protocol'
import { deleteUploadJobFiles, type QueuedUploadFile, saveUploadJobFiles } from './queue_store'

export const UPLOAD_QUEUE_POLL_INTERVAL_MS = 200

export const buildUploadDedupeKey = (rawDate: string, files: File[]): string =>
  `${rawDate.trim()}|${files
    .map((file) => `${file.name}:${file.size}:${file.lastModified}`)
    .join(',')}`

export const saveFilesForUploadJob = async (
  jobId: string,
  files: QueuedUploadFile[],
): Promise<void> => {
  await saveUploadJobFiles(jobId, files)
}

export const discardUploadJobFiles = async (jobId: string): Promise<void> => {
  try {
    await deleteUploadJobFiles(jobId)
  } catch {
    // Сиротский файл в IndexedDB не мешает загрузке.
  }
}

export const requestEnqueueUploadJob = async (input: {
  jobId: string
  rawDate: string
  dedupeKey: string
  fileNames: string[]
  locale: Locale
}): Promise<EnqueueUploadJobResponse> => {
  try {
    const response = (await browser.runtime.sendMessage({
      action: ENQUEUE_UPLOAD_JOB_ACTION,
      ...input,
    })) as EnqueueUploadJobResponse | undefined
    if (response && typeof response === 'object' && 'ok' in response) return response
  } catch {
    // Сообщение в фон могло не дойти — покажем ошибку в форме.
  }
  return { ok: false }
}

/**
 * Состояние очереди или `null`, если фон не ответил: временная ошибка связи
 * не должна выглядеть как отмена задания.
 */
export const requestUploadQueueState = async (): Promise<UploadQueueState | null> => {
  try {
    const response = (await browser.runtime.sendMessage({
      action: GET_UPLOAD_QUEUE_STATE_ACTION,
    })) as Partial<UploadQueueState> | undefined
    if (response && typeof response === 'object' && 'active' in response) {
      return {
        active: response.active ?? null,
        lastResult: response.lastResult ?? null,
      }
    }
  } catch {
    // Очередь — необязательная подсказка при открытии; ошибку не показываем.
  }
  return null
}

export const requestUploadJob = async (jobId: string): Promise<UploadJobSnapshot | null> => {
  try {
    const response = (await browser.runtime.sendMessage({
      action: GET_UPLOAD_JOB_ACTION,
      jobId,
    })) as { ok?: boolean; job?: UploadJobSnapshot | null } | undefined
    if (response?.ok) return response.job ?? null
  } catch {
    // Статус уточним следующим опросом.
  }
  return null
}

export const requestCancelUploadJob = async (jobId?: string): Promise<CancelUploadJobResponse> => {
  try {
    const response = (await browser.runtime.sendMessage({
      action: CANCEL_UPLOAD_JOB_ACTION,
      jobId,
    })) as CancelUploadJobResponse | undefined
    if (response && typeof response === 'object') return response
  } catch {
    // Отмена не дошла до фона — опрос покажет фактическое состояние.
  }
  return { ok: false, job: null }
}

export const requestAcknowledgeUploadJob = async (jobId: string): Promise<void> => {
  try {
    await browser.runtime.sendMessage({
      action: ACKNOWLEDGE_UPLOAD_JOB_ACTION,
      jobId,
    })
  } catch {
    // Неподтверждённый результат просто покажется ещё раз при открытии.
  }
}
