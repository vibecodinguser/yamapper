import type { MessageHandler } from '@/lib/background/message_router'
import { runBackgroundTask } from '@/lib/background/tasks'
import { getErrorMessage } from '@/lib/errors'
import { getBackgroundLocale } from '@/lib/i18n'
import { isTrustedPanelSender, logRejectedMessage } from '@/lib/message_auth'
import type { UndoUploadResult } from '@/lib/upload/types'
import { undoLastUpload } from '@/lib/upload/undo'
import {
  GET_LAST_UPLOAD_BATCH_ACTION,
  getLastUndoableBatch,
  toUploadBatchSummary,
  UNDO_LAST_UPLOAD_ACTION,
} from '@/lib/upload_history'

export const handleGetLastUploadBatch: MessageHandler = (_message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(GET_LAST_UPLOAD_BATCH_ACTION, sender)
    sendResponse({ ok: false, batch: null })
    return true
  }

  const task = (async function getLastBatch() {
    try {
      const batch = await getLastUndoableBatch()
      sendResponse({ ok: true, batch: batch ? toUploadBatchSummary(batch) : null })
    } catch (error: unknown) {
      console.warn('[yamapper] getLastUploadBatch failed:', error)
      sendResponse({ ok: false, batch: null })
    }
  })()
  runBackgroundTask(task, GET_LAST_UPLOAD_BATCH_ACTION)
  return true
}

export const handleUndoLastUpload: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(UNDO_LAST_UPLOAD_ACTION, sender)
    sendResponse({ ok: false, code: 'FAILED' } satisfies UndoUploadResult)
    return true
  }

  const batchId = typeof message.batchId === 'string' ? message.batchId : undefined
  const locale = getBackgroundLocale(message)
  const task = (async function undo() {
    try {
      sendResponse(await undoLastUpload({ batchId, locale }))
    } catch (error: unknown) {
      console.error('[yamapper] undoLastUpload failed:', error)
      sendResponse({
        ok: false,
        code: 'FAILED',
        message: getErrorMessage(error, ''),
      } satisfies UndoUploadResult)
    }
  })()
  runBackgroundTask(task, UNDO_LAST_UPLOAD_ACTION)
  return true
}
