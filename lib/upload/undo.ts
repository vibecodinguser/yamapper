import { resolveDiskAccess } from '@/lib/background/disk_access'
import { getErrorCode, getErrorMessage } from '@/lib/errors'
import { createTranslator, type Locale } from '@/lib/i18n'
import { createNmapOutputTemplate } from '@/lib/nmap_index'
import { AUTH_REQUIRED, PERMISSION_REQUIRED } from '@/lib/notes/storage/errors'
import {
  findUploadBatch,
  getLastUndoableBatch,
  markUploadBatchUndone,
  toUploadBatchSummary,
  type UploadBatchRecord,
} from '@/lib/upload_history'
import { getIndexJsonRevision, readIndexJson, uploadIndexJson } from '@/lib/yandex/client'
import { removeBatchObjectsFromIndex } from './rollback'
import type { UndoUploadResult } from './types'

export type UndoUploadDeps = {
  resolveDiskAccess?: typeof resolveDiskAccess
  readIndexJson?: typeof readIndexJson
  getIndexJsonRevision?: typeof getIndexJsonRevision
  uploadIndexJson?: typeof uploadIndexJson
  findUploadBatch?: (batchId: string) => Promise<UploadBatchRecord | null>
  getLastUndoableBatch?: () => Promise<UploadBatchRecord | null>
  markUploadBatchUndone?: (batchId: string) => Promise<UploadBatchRecord | null>
}

const mapAccessError = (code: string, t: ReturnType<typeof createTranslator>) => {
  if (code === PERMISSION_REQUIRED) {
    return { code: 'PERMISSION_REQUIRED' as const, message: t('upload.authDiskRequired') }
  }
  return { code: 'AUTH_REQUIRED' as const, message: t('upload.authRequired') }
}

/** Откатывает партию: удаляет только её объекты из актуального index.json. */
export const undoLastUpload = async ({
  batchId,
  locale,
  deps = {},
}: {
  batchId?: string
  locale: Locale
  deps?: UndoUploadDeps
}): Promise<UndoUploadResult> => {
  const t = createTranslator(locale)
  const access = await (deps.resolveDiskAccess ?? resolveDiskAccess)()
  if (!access.ok) {
    const mapped = mapAccessError(access.error, t)
    return { ok: false, ...mapped }
  }

  const batch = batchId
    ? await (deps.findUploadBatch ?? findUploadBatch)(batchId)
    : await (deps.getLastUndoableBatch ?? getLastUndoableBatch)()
  if (!batch || batch.undoneAt !== undefined) {
    return { ok: false, code: 'NO_BATCH', message: t('upload.undoNothing') }
  }

  const targetDate = batch.date.trim() || undefined
  try {
    const state = await (deps.readIndexJson ?? readIndexJson)({
      token: access.token,
      targetDate,
    })
    const currentIndex = state.data ?? createNmapOutputTemplate()
    const rolledBack = removeBatchObjectsFromIndex({
      index: currentIndex,
      objectIds: batch.objectIds,
    })

    const latestRevision = await (deps.getIndexJsonRevision ?? getIndexJsonRevision)({
      token: access.token,
      targetDate,
    })
    if (latestRevision !== state.revision) {
      return { ok: false, code: 'INDEX_CONFLICT', message: t('upload.indexChanged') }
    }

    if (rolledBack.removedCount > 0) {
      await (deps.uploadIndexJson ?? uploadIndexJson)({
        data: rolledBack.index,
        token: access.token,
        targetDate,
      })
    }
    await (deps.markUploadBatchUndone ?? markUploadBatchUndone)(batch.batchId)

    return {
      ok: true,
      removedCount: rolledBack.removedCount,
      batch: toUploadBatchSummary(batch),
      message: t('upload.undoComplete', { count: rolledBack.removedCount }),
    }
  } catch (error: unknown) {
    const code = getErrorCode(error)
    if (code === AUTH_REQUIRED || code === PERMISSION_REQUIRED) {
      const mapped = mapAccessError(code, t)
      return { ok: false, ...mapped }
    }
    return {
      ok: false,
      code: 'FAILED',
      message: getErrorMessage(error, t('upload.undoFailed')),
    }
  }
}
