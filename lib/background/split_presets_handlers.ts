/**
 * Фоновые обработчики хранения пресетов слоёв Nakarte на Яндекс.Диске.
 *
 * Content script раздельного вида не может сам ходить в API Диска: токен и
 * разрешения живут в background. Он читает и пишет один JSON-файл в папке
 * приложения; слияние с локальной копией делает `presets_sync.ts`.
 */
import { type DiskAccessResult, resolveDiskAccess } from '@/lib/background/disk_access'
import type { MessageHandler } from '@/lib/background/message_router'
import { runBackgroundTask } from '@/lib/background/tasks'
import { getErrorMessage } from '@/lib/errors'
import {
  createSplitPresetsFile,
  parseSplitPresetsFile,
  SPLIT_PRESETS_DISK_PATH,
  serializeSplitPresetsFile,
} from '@/lib/go_to_split_view/presets_file'
import {
  SPLIT_PRESETS_LOAD_ACTION,
  SPLIT_PRESETS_SAVE_ACTION,
  type SplitPresetsLoadResponse,
  type SplitPresetsSaveResponse,
} from '@/lib/go_to_split_view/presets_protocol'
import {
  isTrustedNmapsOrPanelSender,
  logRejectedMessage,
  type RuntimeMessageSender,
} from '@/lib/message_auth'
import { toDiskAccessError } from '@/lib/notes/storage/errors'
import { renewStoredAuthIfDue } from '@/lib/yandex/auth'
import { downloadDiskText, uploadDiskFile } from '@/lib/yandex/disk_files'

const ACCESS_DENIED = 'ACCESS_DENIED'
const INVALID_PRESETS = 'INVALID_PRESETS'

const resolvePresetsAccess = async (): Promise<DiskAccessResult> => {
  // Токен мог подойти к сроку: пробуем продлить до запроса к Диску.
  await renewStoredAuthIfDue()
  return resolveDiskAccess()
}

const errorResponse = (error: unknown, fallback: string): { ok: false; error: string } => {
  const accessError = toDiskAccessError(error)
  if (accessError) return { ok: false, error: accessError }
  console.warn('[yamapper] split presets disk operation failed:', error)
  return { ok: false, error: getErrorMessage(error, fallback) }
}

const checkSender = (
  action: string,
  sender: RuntimeMessageSender,
  sendResponse: (response: unknown) => void,
): boolean => {
  if (isTrustedNmapsOrPanelSender(sender)) return true
  logRejectedMessage(action, sender)
  sendResponse({ ok: false, error: ACCESS_DENIED })
  return false
}

export const handleSplitPresetsLoad: MessageHandler = (_message, sender, sendResponse) => {
  if (!checkSender(SPLIT_PRESETS_LOAD_ACTION, sender, sendResponse)) return true

  const task = (async () => {
    try {
      const access = await resolvePresetsAccess()
      if (!access.ok) {
        const response: SplitPresetsLoadResponse = { ok: false, error: access.error }
        sendResponse(response)
        return
      }

      const text = await downloadDiskText({
        logicalPath: SPLIT_PRESETS_DISK_PATH,
        token: access.token,
      })
      if (text === null) {
        const response: SplitPresetsLoadResponse = { ok: true, file: null }
        sendResponse(response)
        return
      }

      const file = parseSplitPresetsFile(text)
      if (!file) {
        console.warn('[yamapper] split presets file is corrupt, ignoring:', SPLIT_PRESETS_DISK_PATH)
      }
      const response: SplitPresetsLoadResponse = { ok: true, file }
      sendResponse(response)
    } catch (error: unknown) {
      const response = errorResponse(error, 'Не удалось загрузить пресеты с Диска')
      sendResponse(response satisfies SplitPresetsLoadResponse)
    }
  })()

  runBackgroundTask(task, SPLIT_PRESETS_LOAD_ACTION)
  return true
}

export const handleSplitPresetsSave: MessageHandler = (message, sender, sendResponse) => {
  if (!checkSender(SPLIT_PRESETS_SAVE_ACTION, sender, sendResponse)) return true

  const file = createSplitPresetsFile({
    presets: message.presets,
    updatedAt: message.updatedAt,
  })

  const task = (async () => {
    if (!file) {
      sendResponse({ ok: false, error: INVALID_PRESETS } satisfies SplitPresetsSaveResponse)
      return
    }

    try {
      const access = await resolvePresetsAccess()
      if (!access.ok) {
        sendResponse({ ok: false, error: access.error } satisfies SplitPresetsSaveResponse)
        return
      }

      await uploadDiskFile({
        logicalPath: SPLIT_PRESETS_DISK_PATH,
        token: access.token,
        body: serializeSplitPresetsFile(file),
        contentType: 'application/json',
      })
      sendResponse({ ok: true } satisfies SplitPresetsSaveResponse)
    } catch (error: unknown) {
      sendResponse(errorResponse(error, 'Не удалось сохранить пресеты на Диск'))
    }
  })()

  runBackgroundTask(task, SPLIT_PRESETS_SAVE_ACTION)
  return true
}
