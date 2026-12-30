import { resolveDiskAccess } from '@/lib/background/disk_access'
import { getErrorCode, getErrorMessage } from '@/lib/errors'
import { createTranslator, type Locale } from '@/lib/i18n'
import { createNmapOutputTemplate, mergeNmapOutputTemplate } from '@/lib/nmap_index'
import { PERMISSION_REQUIRED } from '@/lib/notes/storage/errors'
import { saveUploadBatch, toUploadBatchSummary } from '@/lib/upload_history'
import {
  ensureUploadFolder,
  getIndexJsonRevision,
  readIndexJson,
  uploadIndexJson,
  verifyDiskAccess,
} from '@/lib/yandex/client'
import { saveUploadBackup } from './backups'
import { createUploadLog } from './logs'
import type { ProcessedFileInput, UploadLogEntry, UploadResult } from './types'

export type UploadYandexDeps = {
  resolveDiskAccess?: typeof resolveDiskAccess
  verifyDiskAccess?: typeof verifyDiskAccess
  ensureUploadFolder?: typeof ensureUploadFolder
  readIndexJson?: typeof readIndexJson
  getIndexJsonRevision?: typeof getIndexJsonRevision
  uploadIndexJson?: typeof uploadIndexJson
  saveUploadBackup?: typeof saveUploadBackup
  saveUploadBatch?: typeof saveUploadBatch
  newBatchId?: () => string
  now?: () => number
  /** Сколько раз перечитать index.json при конфликте ревизии. */
  maxConflictRetries?: number
}

const collectNewObjectIds = ({
  currentPaths,
  currentPoints,
  newPaths,
  newPoints,
}: {
  currentPaths: string[]
  currentPoints: string[]
  newPaths: string[]
  newPoints: string[]
}): string[] => {
  const existing = new Set([...currentPaths, ...currentPoints])
  const added = new Set<string>()
  for (const id of [...newPaths, ...newPoints]) {
    if (!existing.has(id)) added.add(id)
  }
  return Array.from(added)
}

/** Загружает уже сконвертированные данные на Яндекс.Диск. */
export const uploadProcessedFilesToYandexDisk = async ({
  files,
  targetDate,
  locale,
  deps = {},
}: {
  files: ProcessedFileInput[]
  targetDate?: string
  /** Язык панели, отправившей загрузку: фон своего DOM редактора не видит. */
  locale: Locale
  deps?: UploadYandexDeps
}): Promise<UploadResult> => {
  const t = createTranslator(locale)
  const logs: UploadLogEntry[] = []
  const pushLog = (level: UploadLogEntry['level'], message: string, code?: string) => {
    logs.push(createUploadLog(level, message, code))
  }
  /** Ошибка запроса к Диску: код сохраняем, чтобы отличить протухший токен от сети. */
  const pushError = (error: unknown, fallback: string) => {
    logs.push(createUploadLog('error', getErrorMessage(error, fallback), getErrorCode(error)))
  }

  if (files.length === 0) {
    pushLog('error', t('upload.noDataToUpload'))
    return { ok: false, logs, processedCount: 0, skippedCount: 0 }
  }

  const resolveAccess = deps.resolveDiskAccess ?? resolveDiskAccess
  const access = await resolveAccess()
  if (!access.ok) {
    const errorKey =
      access.error === PERMISSION_REQUIRED ? 'upload.authDiskRequired' : 'upload.authRequired'
    pushLog('error', t(errorKey), access.error)
    return { ok: false, logs, processedCount: 0, skippedCount: 0 }
  }

  const { token } = access
  const verifyAccess = deps.verifyDiskAccess ?? verifyDiskAccess
  const ensureFolder = deps.ensureUploadFolder ?? ensureUploadFolder

  try {
    pushLog('info', t('upload.checkingDiskAccess'))
    await verifyAccess({ token })
    pushLog('info', t('upload.checkingFolders'))
    await ensureFolder({ token, targetDate })
    pushLog('success', t('upload.foldersReady'))
  } catch (error: unknown) {
    pushError(error, t('upload.diskAccessError'))
    return { ok: false, logs, processedCount: 0, skippedCount: 0 }
  }

  let newData = createNmapOutputTemplate()
  for (const file of files) {
    newData = mergeNmapOutputTemplate(newData, file.result)
  }
  const batchId = (deps.newBatchId ?? (() => crypto.randomUUID()))()
  const maxConflictRetries = deps.maxConflictRetries ?? 2
  const readIndex = deps.readIndexJson ?? readIndexJson
  const getRevision = deps.getIndexJsonRevision ?? getIndexJsonRevision
  const saveBackup = deps.saveUploadBackup ?? saveUploadBackup
  const writeIndex = deps.uploadIndexJson ?? uploadIndexJson

  let currentIndex = createNmapOutputTemplate()
  let addedIds: string[] = []
  let backupPath = ''
  let hadExistingObjects = false

  for (let attempt = 0; ; attempt += 1) {
    try {
      pushLog('info', t('upload.loadingIndex'))
      const state = await readIndex({ token, targetDate })
      currentIndex = state.data ?? createNmapOutputTemplate()
      pushLog('success', state.data ? t('upload.indexLoaded') : t('upload.indexCreated'))

      let latestRevision: string | null
      try {
        latestRevision = await getRevision({ token, targetDate })
      } catch (error: unknown) {
        pushError(error, t('upload.indexLoadError'))
        return { ok: false, logs, processedCount: 0, skippedCount: 0 }
      }

      if (latestRevision !== state.revision) {
        if (attempt < maxConflictRetries) continue
        pushLog('error', t('upload.indexChanged'), 'INDEX_CONFLICT')
        return { ok: false, logs, processedCount: 0, skippedCount: 0 }
      }

      const finalIndex = mergeNmapOutputTemplate(currentIndex, newData)
      hadExistingObjects =
        Object.keys(currentIndex.paths ?? {}).length > 0 ||
        Object.keys(currentIndex.points ?? {}).length > 0
      addedIds = collectNewObjectIds({
        currentPaths: Object.keys(currentIndex.paths ?? {}),
        currentPoints: Object.keys(currentIndex.points ?? {}),
        newPaths: Object.keys(newData.paths ?? {}),
        newPoints: Object.keys(newData.points ?? {}),
      })

      try {
        backupPath = await saveBackup({
          token,
          targetDate,
          batchId,
          data: currentIndex,
        })
      } catch (error: unknown) {
        pushLog('error', t('upload.backupError'), getErrorCode(error))
        return { ok: false, logs, processedCount: files.length, skippedCount: 0 }
      }

      try {
        pushLog('info', t('upload.uploadingToNotebook'))
        await writeIndex({
          data: finalIndex,
          token,
          targetDate,
        })
        pushLog('success', t('upload.indexUploaded'))
        break
      } catch (error: unknown) {
        pushError(error, t('upload.saveError'))
        return { ok: false, logs, processedCount: files.length, skippedCount: 0 }
      }
    } catch (error: unknown) {
      pushError(error, t('upload.indexLoadError'))
      return { ok: false, logs, processedCount: 0, skippedCount: 0 }
    }
  }

  const record = {
    batchId,
    date: targetDate ?? '',
    files: files.map((file) => file.name),
    objectCount: addedIds.length,
    objectIds: addedIds,
    createdAt: (deps.now ?? Date.now)(),
    backupPath,
  }
  try {
    await (deps.saveUploadBatch ?? saveUploadBatch)(record)
  } catch (error: unknown) {
    console.warn('[yamapper] failed to save upload history:', error)
  }

  if (files.length === 1) {
    pushLog('success', t('upload.uploadCompleteSummary'))
  } else {
    pushLog('success', t('upload.uploadCompleteSummaryMultiple', { count: files.length }))
  }
  return {
    ok: true,
    logs,
    processedCount: 1,
    skippedCount: 0,
    batch: toUploadBatchSummary(record),
    ...(hadExistingObjects ? { appendedToExistingDate: true } : {}),
  }
}
