import { browser } from 'wxt/browser'
import type { MassOperationKind, MassOperationRecord, MassOperationSummary } from './types'

export const GET_LAST_MASS_OPERATION_ACTION = 'getLastMassOperation' as const
export const MASS_SHIFT_BATCH_ACTION = 'massShiftBatch' as const
export const MASS_DUPLICATE_BATCH_ACTION = 'massDuplicateBatch' as const
export const MASS_PASTE_BATCH_ACTION = 'massPasteBatch' as const
export const UNDO_MASS_OPERATION_ACTION = 'undoMassOperation' as const

export const MASS_OPERATIONS_STORAGE_KEY = 'yamapper.mass_operations.v1'
const MAX_HISTORY_ENTRIES = 20

const isMassOperationKind = (value: unknown): value is MassOperationKind =>
  value === 'shift' || value === 'duplicate' || value === 'paste'

const isMassOperationRecord = (value: unknown): value is MassOperationRecord => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return (
    typeof record.operationId === 'string' &&
    isMassOperationKind(record.kind) &&
    typeof record.batchId === 'string' &&
    typeof record.date === 'string' &&
    typeof record.createdAt === 'number' &&
    typeof record.affectedCount === 'number' &&
    typeof record.backupPath === 'string' &&
    (record.undoneAt === undefined || typeof record.undoneAt === 'number')
  )
}

export const toMassOperationSummary = (record: MassOperationRecord): MassOperationSummary => ({
  operationId: record.operationId,
  kind: record.kind,
  batchId: record.batchId,
  date: record.date,
  createdAt: record.createdAt,
  affectedCount: record.affectedCount,
})

export const readMassOperations = async (): Promise<MassOperationRecord[]> => {
  try {
    const stored = await browser.storage.local.get(MASS_OPERATIONS_STORAGE_KEY)
    const raw = stored[MASS_OPERATIONS_STORAGE_KEY]
    if (!Array.isArray(raw)) return []
    return raw.filter(isMassOperationRecord)
  } catch {
    return []
  }
}

const writeMassOperations = async (records: MassOperationRecord[]): Promise<void> => {
  await browser.storage.local.set({
    [MASS_OPERATIONS_STORAGE_KEY]: records.slice(0, MAX_HISTORY_ENTRIES),
  })
}

export const saveMassOperation = async (record: MassOperationRecord): Promise<void> => {
  const history = await readMassOperations()
  const withoutSame = history.filter((entry) => entry.operationId !== record.operationId)
  await writeMassOperations([record, ...withoutSame])
}

export const removeMassOperation = async (operationId: string): Promise<void> => {
  const history = await readMassOperations()
  const next = history.filter((entry) => entry.operationId !== operationId)
  if (next.length !== history.length) await writeMassOperations(next)
}

export const findMassOperation = async (
  operationId: string,
): Promise<MassOperationRecord | null> => {
  const history = await readMassOperations()
  return history.find((entry) => entry.operationId === operationId) ?? null
}

export const getLastUndoableMassOperation = async (
  batchId?: string,
): Promise<MassOperationRecord | null> => {
  const history = await readMassOperations()
  return (
    history.find(
      (entry) => entry.undoneAt === undefined && (!batchId || entry.batchId === batchId),
    ) ?? null
  )
}

export const markMassOperationUndone = async (
  operationId: string,
  undoneAt: number = Date.now(),
): Promise<MassOperationRecord | null> => {
  const history = await readMassOperations()
  let updated: MassOperationRecord | null = null
  const next = history.map((entry) => {
    if (entry.operationId !== operationId) return entry
    updated = { ...entry, undoneAt }
    return updated
  })
  if (updated) await writeMassOperations(next)
  return updated
}
