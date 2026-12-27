import type { MessageHandler } from '@/lib/background/message_router'
import { runBackgroundTask } from '@/lib/background/tasks'
import { getErrorMessage } from '@/lib/errors'
import { getBackgroundLocale } from '@/lib/i18n'
import { isTrustedPanelSender, logRejectedMessage } from '@/lib/message_auth'
import {
  ACKNOWLEDGE_UPLOAD_JOB_ACTION,
  CANCEL_UPLOAD_JOB_ACTION,
  ENQUEUE_UPLOAD_JOB_ACTION,
  GET_UPLOAD_JOB_ACTION,
  GET_UPLOAD_QUEUE_STATE_ACTION,
} from '@/lib/upload/queue_protocol'
import { uploadQueueService } from '@/lib/upload/queue_service'

const getString = (message: Record<string, unknown>, key: string): string | null => {
  const value = message[key]
  return typeof value === 'string' ? value : null
}

const getFileNames = (message: Record<string, unknown>): string[] => {
  if (!Array.isArray(message.fileNames)) return []
  return message.fileNames.filter((item): item is string => typeof item === 'string')
}

export const handleEnqueueUploadJob: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(ENQUEUE_UPLOAD_JOB_ACTION, sender)
    sendResponse({ ok: false, error: 'Доступ запрещён' })
    return true
  }

  const jobId = getString(message, 'jobId')
  const rawDate = getString(message, 'rawDate')
  const dedupeKey = getString(message, 'dedupeKey')
  const task = (async function enqueue() {
    if (!jobId || !rawDate || !dedupeKey) {
      sendResponse({ ok: false, error: 'Некорректные параметры задания' })
      return
    }
    try {
      const response = await uploadQueueService.enqueue({
        jobId,
        rawDate,
        locale: getBackgroundLocale(message),
        dedupeKey,
        fileNames: getFileNames(message),
      })
      sendResponse(response)
    } catch (error: unknown) {
      console.error('[yamapper] enqueueUploadJob failed:', error)
      sendResponse({
        ok: false,
        error: getErrorMessage(error, 'Не удалось поставить загрузку в очередь'),
      })
    }
  })()
  runBackgroundTask(task, ENQUEUE_UPLOAD_JOB_ACTION)
  return true
}

export const handleGetUploadQueueState: MessageHandler = (_message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(GET_UPLOAD_QUEUE_STATE_ACTION, sender)
    sendResponse({ ok: false })
    return true
  }

  const task = (async function getState() {
    try {
      sendResponse({ ok: true, ...(await uploadQueueService.getState()) })
    } catch (error: unknown) {
      console.warn('[yamapper] getUploadQueueState failed:', error)
      sendResponse({ ok: false })
    }
  })()
  runBackgroundTask(task, GET_UPLOAD_QUEUE_STATE_ACTION)
  return true
}

export const handleGetUploadJob: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(GET_UPLOAD_JOB_ACTION, sender)
    sendResponse({ ok: false, job: null })
    return true
  }

  const jobId = getString(message, 'jobId')
  const task = (async function getJob() {
    if (!jobId) {
      sendResponse({ ok: false, job: null })
      return
    }
    try {
      sendResponse({ ok: true, job: await uploadQueueService.getJob(jobId) })
    } catch (error: unknown) {
      console.warn('[yamapper] getUploadJob failed:', error)
      sendResponse({ ok: false, job: null })
    }
  })()
  runBackgroundTask(task, GET_UPLOAD_JOB_ACTION)
  return true
}

export const handleCancelUploadJob: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(CANCEL_UPLOAD_JOB_ACTION, sender)
    sendResponse({ ok: false, job: null })
    return true
  }

  const jobId = getString(message, 'jobId') ?? undefined
  const task = (async function cancelJob() {
    try {
      sendResponse(await uploadQueueService.cancel(jobId))
    } catch (error: unknown) {
      console.warn('[yamapper] cancelUploadJob failed:', error)
      sendResponse({ ok: false, job: null })
    }
  })()
  runBackgroundTask(task, CANCEL_UPLOAD_JOB_ACTION)
  return true
}

export const handleAcknowledgeUploadJob: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(ACKNOWLEDGE_UPLOAD_JOB_ACTION, sender)
    sendResponse({ ok: false })
    return true
  }

  const jobId = getString(message, 'jobId')
  const task = (async function acknowledgeJob() {
    if (!jobId) {
      sendResponse({ ok: false })
      return
    }
    try {
      await uploadQueueService.acknowledge(jobId)
      sendResponse({ ok: true })
    } catch (error: unknown) {
      console.warn('[yamapper] acknowledgeUploadJob failed:', error)
      sendResponse({ ok: false })
    }
  })()
  runBackgroundTask(task, ACKNOWLEDGE_UPLOAD_JOB_ACTION)
  return true
}
