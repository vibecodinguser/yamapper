import type { MessageHandler } from '@/lib/background/message_router'
import { runBackgroundTask } from '@/lib/background/tasks'
import { getErrorMessage } from '@/lib/errors'
import {
  duplicateUploadBatch,
  GET_LAST_MASS_OPERATION_ACTION,
  getLastUndoableMassOperation,
  MASS_DUPLICATE_BATCH_ACTION,
  MASS_PASTE_BATCH_ACTION,
  MASS_SHIFT_BATCH_ACTION,
  type MassOperationResult,
  pasteClipboardIntoBatch,
  shiftUploadBatch,
  toMassOperationSummary,
  UNDO_MASS_OPERATION_ACTION,
  undoMassOperation,
} from '@/lib/geometry_clipboard'
import { getBackgroundLocale } from '@/lib/i18n'
import { isTrustedPanelSender, logRejectedMessage } from '@/lib/message_auth'

const failedResult = (error: unknown): MassOperationResult => ({
  ok: false,
  code: 'FAILED',
  message: getErrorMessage(error, ''),
})

const readBatchId = (message: Record<string, unknown>): string =>
  typeof message.batchId === 'string' ? message.batchId : ''

const readOptionalNumber = (value: unknown): number | undefined =>
  typeof value === 'number' ? value : undefined

export const handleGetLastMassOperation: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(GET_LAST_MASS_OPERATION_ACTION, sender)
    sendResponse({ ok: false, operation: null })
    return true
  }

  const batchId = readBatchId(message)
  const task = (async function getLastOperation() {
    try {
      const record = await getLastUndoableMassOperation(batchId || undefined)
      sendResponse({
        ok: true,
        operation: record ? toMassOperationSummary(record) : null,
      })
    } catch (error: unknown) {
      console.warn('[yamapper] getLastMassOperation failed:', error)
      sendResponse({ ok: false, operation: null })
    }
  })()
  runBackgroundTask(task, GET_LAST_MASS_OPERATION_ACTION)
  return true
}

export const handleMassShiftBatch: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(MASS_SHIFT_BATCH_ACTION, sender)
    sendResponse(failedResult(new Error('Untrusted sender')))
    return true
  }

  const batchId = readBatchId(message)
  const dx = readOptionalNumber(message.dx)
  const dy = readOptionalNumber(message.dy)
  const locale = getBackgroundLocale(message)
  const task = (async function shiftBatch() {
    try {
      sendResponse(
        await shiftUploadBatch({
          batchId,
          dx: dx ?? Number.NaN,
          dy: dy ?? Number.NaN,
          locale,
        }),
      )
    } catch (error: unknown) {
      console.error('[yamapper] massShiftBatch failed:', error)
      sendResponse(failedResult(error))
    }
  })()
  runBackgroundTask(task, MASS_SHIFT_BATCH_ACTION)
  return true
}

export const handleMassDuplicateBatch: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(MASS_DUPLICATE_BATCH_ACTION, sender)
    sendResponse(failedResult(new Error('Untrusted sender')))
    return true
  }

  const batchId = readBatchId(message)
  const dx = readOptionalNumber(message.dx)
  const dy = readOptionalNumber(message.dy)
  const locale = getBackgroundLocale(message)
  const task = (async function duplicateBatch() {
    try {
      sendResponse(await duplicateUploadBatch({ batchId, dx, dy, locale }))
    } catch (error: unknown) {
      console.error('[yamapper] massDuplicateBatch failed:', error)
      sendResponse(failedResult(error))
    }
  })()
  runBackgroundTask(task, MASS_DUPLICATE_BATCH_ACTION)
  return true
}

export const handleMassPasteBatch: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(MASS_PASTE_BATCH_ACTION, sender)
    sendResponse(failedResult(new Error('Untrusted sender')))
    return true
  }

  const batchId = readBatchId(message)
  const dx = readOptionalNumber(message.dx)
  const dy = readOptionalNumber(message.dy)
  const locale = getBackgroundLocale(message)
  const task = (async function pasteBatch() {
    try {
      sendResponse(await pasteClipboardIntoBatch({ batchId, dx, dy, locale }))
    } catch (error: unknown) {
      console.error('[yamapper] massPasteBatch failed:', error)
      sendResponse(failedResult(error))
    }
  })()
  runBackgroundTask(task, MASS_PASTE_BATCH_ACTION)
  return true
}

export const handleUndoMassOperation: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(UNDO_MASS_OPERATION_ACTION, sender)
    sendResponse(failedResult(new Error('Untrusted sender')))
    return true
  }

  const operationId = typeof message.operationId === 'string' ? message.operationId : undefined
  const locale = getBackgroundLocale(message)
  const task = (async function undoOperation() {
    try {
      sendResponse(await undoMassOperation({ operationId, locale }))
    } catch (error: unknown) {
      console.error('[yamapper] undoMassOperation failed:', error)
      sendResponse(failedResult(error))
    }
  })()
  runBackgroundTask(task, UNDO_MASS_OPERATION_ACTION)
  return true
}
