/**
 * Массовые операции над партией загрузки в `index.json` Блокнота.
 *
 * Партия помнит ключи своих объектов (`objectIds`), поэтому сдвиг и
 * дублирование работают по ним, не трогая чужие записи. Вставка из буфера
 * геометрии добавляет объекты с новыми UUID. Перед записью проверяется
 * ревизия `index.json`, а для отмены на Диск кладётся снимок затронутых
 * объектов: одна массовая операция — одна запись истории и одна отмена.
 */

import { resolveDiskAccess } from '@/lib/background/disk_access'
import { getErrorCode, getErrorMessage } from '@/lib/errors'
import { createTranslator, type Locale, type MessageKey } from '@/lib/i18n'
import { createNmapOutputTemplate, type NmapIndex, type NmapPoint } from '@/lib/nmap_index'
import { AUTH_REQUIRED, PERMISSION_REQUIRED } from '@/lib/notes/storage/errors'
import { buildUploadBackupPath } from '@/lib/upload/backups'
import { removeBatchObjectsFromIndex } from '@/lib/upload/rollback'
import { findUploadBatch, type UploadBatchRecord } from '@/lib/upload_history'
import { getIndexJsonRevision, readIndexJson, uploadIndexJson } from '@/lib/yandex/client'
import { downloadDiskText, uploadDiskFile } from '@/lib/yandex/disk_files'
import {
  duplicateIndexObjects,
  pasteClipboardIntoIndex,
  restoreIndexObjects,
  shiftIndexObjects,
  snapshotIndexObjects,
} from './geometry'
import {
  findMassOperation,
  getLastUndoableMassOperation,
  markMassOperationUndone,
  saveMassOperation,
  toMassOperationSummary,
} from './history'
import { readGeometryClipboard } from './storage'
import {
  type GeometryClipboard,
  type IndexObjectsSnapshot,
  isCoordinatesPath,
  isFiniteCoordinate,
  type MassOperationKind,
  type MassOperationRecord,
  type MassOperationResult,
  type UndoMassOperationResult,
} from './types'

type Translator = ReturnType<typeof createTranslator>

export type MassOperationDeps = {
  resolveDiskAccess?: typeof resolveDiskAccess
  readIndexJson?: typeof readIndexJson
  getIndexJsonRevision?: typeof getIndexJsonRevision
  uploadIndexJson?: typeof uploadIndexJson
  findUploadBatch?: (batchId: string) => Promise<UploadBatchRecord | null>
  readClipboard?: () => Promise<GeometryClipboard | null>
  uploadBackup?: typeof uploadDiskFile
  downloadBackup?: typeof downloadDiskText
  newOperationId?: () => string
  newObjectId?: () => string
  saveMassOperation?: (record: MassOperationRecord) => Promise<void>
  findMassOperation?: (operationId: string) => Promise<MassOperationRecord | null>
  getLastUndoableMassOperation?: (batchId?: string) => Promise<MassOperationRecord | null>
  markMassOperationUndone?: (operationId: string) => Promise<MassOperationRecord | null>
}

type UndoData = {
  version: 1
  snapshot?: IndexObjectsSnapshot
  addedIds?: string[]
}

type BatchContext = {
  batch: UploadBatchRecord
  targetDate?: string
  currentIndex: NmapIndex
  revision: string | null
  token: string
}

const mapAccessError = (
  code: string,
  t: Translator,
): { ok: false; code: 'AUTH_REQUIRED' | 'PERMISSION_REQUIRED'; message: string } => {
  if (code === PERMISSION_REQUIRED) {
    return { ok: false, code: 'PERMISSION_REQUIRED', message: t('upload.authDiskRequired') }
  }
  return { ok: false, code: 'AUTH_REQUIRED', message: t('upload.authRequired') }
}

const readShift = (
  shift: { dx?: number; dy?: number } | undefined,
): { dx: number; dy: number } => ({
  dx: shift?.dx === undefined ? 0 : Number(shift.dx),
  dy: shift?.dy === undefined ? 0 : Number(shift.dy),
})

const isFiniteShift = (shift: { dx: number; dy: number }): boolean =>
  Number.isFinite(shift.dx) && Number.isFinite(shift.dy)

const isValidShift = (shift: { dx: number; dy: number }): boolean =>
  isFiniteShift(shift) && (shift.dx !== 0 || shift.dy !== 0)

const loadBatchContext = async ({
  batchId,
  access,
  deps,
  t,
}: {
  batchId: string
  access: { ok: true; token: string }
  deps: MassOperationDeps
  t: Translator
}): Promise<{ ok: true; context: BatchContext } | { ok: false; result: MassOperationResult }> => {
  const batch = await (deps.findUploadBatch ?? findUploadBatch)(batchId)
  if (!batch || batch.undoneAt !== undefined) {
    return {
      ok: false,
      result: { ok: false, code: 'NO_BATCH', message: t('massOps.noBatch') },
    }
  }

  const targetDate = batch.date.trim() || undefined
  try {
    const state = await (deps.readIndexJson ?? readIndexJson)({
      token: access.token,
      targetDate,
    })
    return {
      ok: true,
      context: {
        batch,
        targetDate,
        currentIndex: state.data ?? createNmapOutputTemplate(),
        revision: state.revision,
        token: access.token,
      },
    }
  } catch (error: unknown) {
    const code = getErrorCode(error)
    if (code === AUTH_REQUIRED || code === PERMISSION_REQUIRED) {
      return { ok: false, result: mapAccessError(code, t) }
    }
    return {
      ok: false,
      result: {
        ok: false,
        code: 'FAILED',
        message: getErrorMessage(error, t('massOps.failed')),
      },
    }
  }
}

const commitOperation = async ({
  context,
  kind,
  nextIndex,
  affectedCount,
  undoData,
  successKey,
  deps,
  t,
}: {
  context: BatchContext
  kind: MassOperationKind
  nextIndex: NmapIndex
  affectedCount: number
  undoData: Omit<UndoData, 'version'>
  successKey: MessageKey
  deps: MassOperationDeps
  t: Translator
}): Promise<MassOperationResult> => {
  try {
    const latestRevision = await (deps.getIndexJsonRevision ?? getIndexJsonRevision)({
      token: context.token,
      targetDate: context.targetDate,
    })
    if (latestRevision !== context.revision) {
      return { ok: false, code: 'INDEX_CONFLICT', message: t('upload.indexChanged') }
    }

    const operationId = (deps.newOperationId ?? (() => crypto.randomUUID()))()
    const backupPath = buildUploadBackupPath({
      targetDate: context.targetDate,
      batchId: `mass-${operationId}`,
    })
    const backup: UndoData = { version: 1, ...undoData }
    await (deps.uploadBackup ?? uploadDiskFile)({
      logicalPath: backupPath,
      token: context.token,
      body: JSON.stringify(backup, null, 2),
      contentType: 'application/json',
    })

    await (deps.uploadIndexJson ?? uploadIndexJson)({
      data: nextIndex,
      token: context.token,
      targetDate: context.targetDate,
    })

    const record: MassOperationRecord = {
      operationId,
      kind,
      batchId: context.batch.batchId,
      date: context.batch.date,
      createdAt: Date.now(),
      affectedCount,
      backupPath,
    }
    try {
      await (deps.saveMassOperation ?? saveMassOperation)(record)
    } catch (error: unknown) {
      // Операция на Диске уже применена: не превращаем успех в ошибку,
      // но теряем возможность её отменить.
      console.warn('[yamapper] saveMassOperation failed:', error)
    }

    return {
      ok: true,
      kind,
      affectedCount,
      message: t(successKey, { count: affectedCount }),
      operation: toMassOperationSummary(record),
    }
  } catch (error: unknown) {
    const code = getErrorCode(error)
    if (code === AUTH_REQUIRED || code === PERMISSION_REQUIRED) {
      return mapAccessError(code, t)
    }
    return {
      ok: false,
      code: 'FAILED',
      message: getErrorMessage(error, t('massOps.failed')),
    }
  }
}

/** Сдвигает объекты партии на `dx`/`dy` метров. */
export const shiftUploadBatch = async ({
  batchId,
  dx,
  dy,
  locale,
  deps = {},
}: {
  batchId: string
  dx: number
  dy: number
  locale: Locale
  deps?: MassOperationDeps
}): Promise<MassOperationResult> => {
  const t = createTranslator(locale)
  const shift = readShift({ dx, dy })
  if (!isValidShift(shift)) {
    return { ok: false, code: 'INVALID_SHIFT', message: t('massOps.invalidShift') }
  }

  const access = await (deps.resolveDiskAccess ?? resolveDiskAccess)()
  if (!access.ok) return mapAccessError(access.error, t)

  const loaded = await loadBatchContext({ batchId, access, deps, t })
  if (!loaded.ok) return loaded.result
  const { context } = loaded

  const snapshot = snapshotIndexObjects(context.currentIndex, context.batch.objectIds)
  const shifted = shiftIndexObjects(context.currentIndex, context.batch.objectIds, shift)
  if (shifted.shiftedIds.length === 0) {
    return { ok: false, code: 'NO_OBJECTS', message: t('massOps.noObjects') }
  }

  return commitOperation({
    context,
    kind: 'shift',
    nextIndex: shifted.index,
    affectedCount: shifted.shiftedIds.length,
    undoData: { snapshot },
    successKey: 'massOps.shiftDone',
    deps,
    t,
  })
}

/** Дублирует объекты партии с новыми UUID и сдвигом на `dx`/`dy` метров. */
export const duplicateUploadBatch = async ({
  batchId,
  dx,
  dy,
  locale,
  deps = {},
}: {
  batchId: string
  dx?: number
  dy?: number
  locale: Locale
  deps?: MassOperationDeps
}): Promise<MassOperationResult> => {
  const t = createTranslator(locale)
  const shift = readShift({ dx, dy })
  if (!isFiniteShift(shift)) {
    return { ok: false, code: 'INVALID_SHIFT', message: t('massOps.invalidShift') }
  }

  const access = await (deps.resolveDiskAccess ?? resolveDiskAccess)()
  if (!access.ok) return mapAccessError(access.error, t)

  const loaded = await loadBatchContext({ batchId, access, deps, t })
  if (!loaded.ok) return loaded.result
  const { context } = loaded

  const newId = deps.newObjectId ?? (() => crypto.randomUUID())
  let duplicated: ReturnType<typeof duplicateIndexObjects>
  try {
    duplicated = duplicateIndexObjects(context.currentIndex, context.batch.objectIds, {
      shift,
      newId,
    })
  } catch (error: unknown) {
    return {
      ok: false,
      code: 'FAILED',
      message: getErrorMessage(error, t('massOps.failed')),
    }
  }
  if (duplicated.addedIds.length === 0) {
    return { ok: false, code: 'NO_OBJECTS', message: t('massOps.noObjects') }
  }

  return commitOperation({
    context,
    kind: 'duplicate',
    nextIndex: duplicated.index,
    affectedCount: duplicated.addedIds.length,
    undoData: { addedIds: duplicated.addedIds },
    successKey: 'massOps.duplicateDone',
    deps,
    t,
  })
}

/** Вставляет геометрию из буфера в `index.json` даты партии с новыми UUID. */
export const pasteClipboardIntoBatch = async ({
  batchId,
  dx,
  dy,
  locale,
  deps = {},
}: {
  batchId: string
  dx?: number
  dy?: number
  locale: Locale
  deps?: MassOperationDeps
}): Promise<MassOperationResult> => {
  const t = createTranslator(locale)
  const shift = readShift({ dx, dy })
  if (!isFiniteShift(shift)) {
    return { ok: false, code: 'INVALID_SHIFT', message: t('massOps.invalidShift') }
  }

  const clipboard = await (deps.readClipboard ?? readGeometryClipboard)()
  if (!clipboard || clipboard.parts.length === 0) {
    return { ok: false, code: 'CLIPBOARD_EMPTY', message: t('massOps.clipboardEmpty') }
  }

  const access = await (deps.resolveDiskAccess ?? resolveDiskAccess)()
  if (!access.ok) return mapAccessError(access.error, t)

  const loaded = await loadBatchContext({ batchId, access, deps, t })
  if (!loaded.ok) return loaded.result
  const { context } = loaded

  const newId = deps.newObjectId ?? (() => crypto.randomUUID())
  let pasted: ReturnType<typeof pasteClipboardIntoIndex>
  try {
    pasted = pasteClipboardIntoIndex(context.currentIndex, clipboard, { shift, newId })
  } catch (error: unknown) {
    return {
      ok: false,
      code: 'FAILED',
      message: getErrorMessage(error, t('massOps.failed')),
    }
  }
  if (pasted.addedIds.length === 0) {
    return { ok: false, code: 'NO_OBJECTS', message: t('massOps.noObjects') }
  }

  return commitOperation({
    context,
    kind: 'paste',
    nextIndex: pasted.index,
    affectedCount: pasted.addedIds.length,
    undoData: { addedIds: pasted.addedIds },
    successKey: 'massOps.pasteDone',
    deps,
    t,
  })
}

const parsePointEntry = (value: unknown): NmapPoint | null => {
  if (!value || typeof value !== 'object') return null
  const point = value as Record<string, unknown>
  if (!isFiniteCoordinate(point.coords)) return null
  return {
    coords: [point.coords[0], point.coords[1]],
    desc: typeof point.desc === 'string' ? point.desc : '',
    ...(typeof point.note_time === 'string' ? { note_time: point.note_time } : {}),
    ...(typeof point.note_desc === 'string' ? { note_desc: point.note_desc } : {}),
  }
}

const parseSnapshot = (value: unknown): IndexObjectsSnapshot | null => {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Record<string, unknown>
  const rawPaths = candidate.paths
  const rawPoints = candidate.points
  if (!rawPaths || typeof rawPaths !== 'object' || Array.isArray(rawPaths)) return null
  if (!rawPoints || typeof rawPoints !== 'object' || Array.isArray(rawPoints)) return null

  const paths: Record<string, number[][]> = {}
  for (const [id, coordinates] of Object.entries(rawPaths as Record<string, unknown>)) {
    if (!isCoordinatesPath(coordinates)) return null
    paths[id] = coordinates.map((point) => [point[0], point[1]])
  }

  const points: Record<string, NmapPoint> = {}
  for (const [id, rawPoint] of Object.entries(rawPoints as Record<string, unknown>)) {
    const point = parsePointEntry(rawPoint)
    if (!point) return null
    points[id] = point
  }

  return { paths, points }
}

const parseUndoData = (text: string): UndoData | null => {
  try {
    const raw = JSON.parse(text) as unknown
    if (!raw || typeof raw !== 'object') return null
    const candidate = raw as Record<string, unknown>
    if (candidate.version !== 1) return null

    const data: UndoData = { version: 1 }
    if (candidate.snapshot !== undefined) {
      const snapshot = parseSnapshot(candidate.snapshot)
      if (!snapshot) return null
      data.snapshot = snapshot
    }
    if (candidate.addedIds !== undefined) {
      if (
        !Array.isArray(candidate.addedIds) ||
        !candidate.addedIds.every((id) => typeof id === 'string')
      ) {
        return null
      }
      data.addedIds = [...candidate.addedIds]
    }
    if (!data.snapshot && !data.addedIds) return null
    return data
  } catch {
    return null
  }
}

/** Отменяет последнюю массовую операцию одной записью. */
export const undoMassOperation = async ({
  operationId,
  locale,
  deps = {},
}: {
  operationId?: string
  locale: Locale
  deps?: MassOperationDeps
}): Promise<UndoMassOperationResult> => {
  const t = createTranslator(locale)
  const access = await (deps.resolveDiskAccess ?? resolveDiskAccess)()
  if (!access.ok) return mapAccessError(access.error, t)

  const record = operationId
    ? await (deps.findMassOperation ?? findMassOperation)(operationId)
    : await (deps.getLastUndoableMassOperation ?? getLastUndoableMassOperation)()
  if (!record || record.undoneAt !== undefined) {
    return { ok: false, code: 'NO_OPERATION', message: t('massOps.undoNothing') }
  }

  const targetDate = record.date.trim() || undefined
  try {
    const text = await (deps.downloadBackup ?? downloadDiskText)({
      logicalPath: record.backupPath,
      token: access.token,
    })
    if (text === null) {
      return { ok: false, code: 'FAILED', message: t('massOps.undoBackupMissing') }
    }
    const undoData = parseUndoData(text)
    if (!undoData) {
      return { ok: false, code: 'FAILED', message: t('massOps.undoBackupMissing') }
    }

    const state = await (deps.readIndexJson ?? readIndexJson)({
      token: access.token,
      targetDate,
    })
    const currentIndex = state.data ?? createNmapOutputTemplate()

    let nextIndex = currentIndex
    let affectedCount = 0
    if (undoData.snapshot) {
      const restored = restoreIndexObjects(currentIndex, undoData.snapshot)
      nextIndex = restored.index
      affectedCount = restored.restoredCount
    } else if (undoData.addedIds) {
      const rolledBack = removeBatchObjectsFromIndex({
        index: currentIndex,
        objectIds: undoData.addedIds,
      })
      nextIndex = rolledBack.index
      affectedCount = rolledBack.removedCount
    }

    const latestRevision = await (deps.getIndexJsonRevision ?? getIndexJsonRevision)({
      token: access.token,
      targetDate,
    })
    if (latestRevision !== state.revision) {
      return { ok: false, code: 'INDEX_CONFLICT', message: t('upload.indexChanged') }
    }

    if (affectedCount > 0) {
      await (deps.uploadIndexJson ?? uploadIndexJson)({
        data: nextIndex,
        token: access.token,
        targetDate,
      })
    }
    await (deps.markMassOperationUndone ?? markMassOperationUndone)(record.operationId)

    return {
      ok: true,
      affectedCount,
      message: t('massOps.undoDone', { count: affectedCount }),
      operation: toMassOperationSummary(record),
    }
  } catch (error: unknown) {
    const code = getErrorCode(error)
    if (code === AUTH_REQUIRED || code === PERMISSION_REQUIRED) {
      return mapAccessError(code, t)
    }
    return {
      ok: false,
      code: 'FAILED',
      message: getErrorMessage(error, t('massOps.undoFailed')),
    }
  }
}
