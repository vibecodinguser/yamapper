import type { MessageHandler } from '@/lib/background/message_router'
import { runBackgroundTask } from '@/lib/background/tasks'
import { getErrorCode, getErrorMessage } from '@/lib/errors'
import { isTrustedNmapsOrPanelSender, logRejectedMessage } from '@/lib/message_auth'
import type { NotebookIndexResponse } from '@/lib/notebook_export/protocol'
import { AUTH_REQUIRED, PERMISSION_REQUIRED } from '@/lib/notes/storage/errors'
import { isValidTargetDate } from '@/lib/point_uploader'
import { downloadIndexJson } from '@/lib/yandex/client'
import { resolveDiskAccess } from './disk_access'

export type NotebookIndexLoaderDeps = {
  resolveDiskAccess?: typeof resolveDiskAccess
  downloadIndexJson?: typeof downloadIndexJson
}

/** Читает index.json за дату только на чтение — для экспорта из Блокнота. */
export const loadNotebookIndexForExport = async ({
  targetDate,
  deps = {},
}: {
  targetDate?: string
  deps?: NotebookIndexLoaderDeps
}): Promise<NotebookIndexResponse> => {
  if (!targetDate || !isValidTargetDate(targetDate)) {
    return { ok: false, code: 'INVALID_DATE' }
  }

  const resolveAccess = deps.resolveDiskAccess ?? resolveDiskAccess
  const access = await resolveAccess()
  if (!access.ok) {
    return {
      ok: false,
      code: access.error === PERMISSION_REQUIRED ? 'PERMISSION_REQUIRED' : 'AUTH_REQUIRED',
    }
  }

  const download = deps.downloadIndexJson ?? downloadIndexJson
  try {
    const data = await download({ token: access.token, targetDate })
    if (!data) {
      return { ok: false, code: 'NOT_FOUND' }
    }
    return { ok: true, data }
  } catch (error: unknown) {
    const code = getErrorCode(error)
    if (code === AUTH_REQUIRED || code === PERMISSION_REQUIRED) {
      return { ok: false, code }
    }
    return {
      ok: false,
      code: 'FAILED',
      message: getErrorMessage(error, ''),
    }
  }
}

export const processDownloadNotebookIndex = async (
  message: Record<string, unknown>,
  sendResponse: (response: NotebookIndexResponse) => void,
): Promise<void> => {
  const targetDate = typeof message.targetDate === 'string' ? message.targetDate : undefined
  try {
    sendResponse(await loadNotebookIndexForExport({ targetDate }))
  } catch (error: unknown) {
    console.error('[yamapper] downloadNotebookIndex failed:', error)
    sendResponse({
      ok: false,
      code: 'FAILED',
      message: getErrorMessage(error, ''),
    })
  }
}

export const handleDownloadNotebookIndex: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedNmapsOrPanelSender(sender)) {
    logRejectedMessage('downloadNotebookIndex', sender)
    sendResponse({ ok: false, code: 'FAILED' })
    return true
  }

  const task = processDownloadNotebookIndex(message, sendResponse)
  runBackgroundTask(task, 'downloadNotebookIndex')
  return true
}
