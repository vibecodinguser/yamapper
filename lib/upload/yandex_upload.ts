import { resolveDiskAccess } from '@/lib/background/disk_access'
import { getErrorCode, getErrorMessage } from '@/lib/errors'
import { createTranslator, type Locale } from '@/lib/i18n'
import { createNmapOutputTemplate, mergeNmapOutputTemplate } from '@/lib/nmap_index'
import { PERMISSION_REQUIRED } from '@/lib/notes/storage/errors'
import {
  downloadIndexJson,
  ensureUploadFolder,
  uploadIndexJson,
  verifyDiskAccess,
} from '@/lib/yandex/client'
import { createUploadLog } from './logs'
import type { ProcessedFileInput, UploadLogEntry, UploadResult } from './types'

/** Загружает уже сконвертированные данные на Яндекс.Диск. */
export const uploadProcessedFilesToYandexDisk = async ({
  files,
  targetDate,
  locale,
}: {
  files: ProcessedFileInput[]
  targetDate?: string
  /** Язык панели, отправившей загрузку: фон своего DOM редактора не видит. */
  locale: Locale
}): Promise<UploadResult> => {
  const t = createTranslator(locale)
  const logs: UploadLogEntry[] = []
  const pushLog = (level: UploadLogEntry['level'], message: string) => {
    logs.push(createUploadLog(level, message))
  }
  /** Ошибка запроса к Диску: код сохраняем, чтобы отличить протухший токен от сети. */
  const pushError = (error: unknown, fallback: string) => {
    logs.push(createUploadLog('error', getErrorMessage(error, fallback), getErrorCode(error)))
  }

  if (files.length === 0) {
    pushLog('error', t('upload.noDataToUpload'))
    return { ok: false, logs, processedCount: 0, skippedCount: 0 }
  }

  const access = await resolveDiskAccess()
  if (!access.ok) {
    const errorKey =
      access.error === PERMISSION_REQUIRED ? 'upload.authDiskRequired' : 'upload.authRequired'
    pushLog('error', t(errorKey))
    return { ok: false, logs, processedCount: 0, skippedCount: 0 }
  }

  const { token } = access

  try {
    pushLog('info', t('upload.checkingDiskAccess'))
    await verifyDiskAccess({ token })
    pushLog('info', t('upload.checkingFolders'))
    await ensureUploadFolder({ token, targetDate })
    pushLog('success', t('upload.foldersReady'))
  } catch (error: unknown) {
    pushError(error, t('upload.diskAccessError'))
    return { ok: false, logs, processedCount: 0, skippedCount: 0 }
  }

  let currentIndex = createNmapOutputTemplate()
  try {
    pushLog('info', t('upload.loadingIndex'))
    const existing = await downloadIndexJson({ token, targetDate })
    currentIndex = existing ?? createNmapOutputTemplate()
    pushLog('success', existing ? t('upload.indexLoaded') : t('upload.indexCreated'))
  } catch (error: unknown) {
    pushError(error, t('upload.indexLoadError'))
    return { ok: false, logs, processedCount: 0, skippedCount: 0 }
  }

  let newData = createNmapOutputTemplate()
  for (const file of files) {
    newData = mergeNmapOutputTemplate(newData, file.result)
  }

  try {
    pushLog('info', t('upload.uploadingToNotebook'))
    const finalIndex = mergeNmapOutputTemplate(currentIndex, newData)
    await uploadIndexJson({ data: finalIndex, token, targetDate })
    pushLog('success', t('upload.indexUploaded'))
  } catch (error: unknown) {
    pushError(error, t('upload.saveError'))
    return { ok: false, logs, processedCount: files.length, skippedCount: 0 }
  }

  if (files.length === 1) {
    pushLog('success', t('upload.uploadCompleteSummary'))
  } else {
    pushLog('success', t('upload.uploadCompleteSummaryMultiple', { count: files.length }))
  }
  return { ok: true, logs, processedCount: 1, skippedCount: 0 }
}
