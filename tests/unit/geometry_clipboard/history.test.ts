// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import {
  findMassOperation,
  getLastUndoableMassOperation,
  MASS_OPERATIONS_STORAGE_KEY,
  markMassOperationUndone,
  readMassOperations,
  removeMassOperation,
  saveMassOperation,
  toMassOperationSummary,
} from '@/lib/geometry_clipboard/history'
import type { MassOperationRecord } from '@/lib/geometry_clipboard/types'

const makeRecord = (
  operationId: string,
  overrides: Partial<MassOperationRecord> = {},
): MassOperationRecord => ({
  operationId,
  kind: 'shift',
  batchId: 'batch-1',
  date: '2026-12-26',
  createdAt: 100,
  affectedCount: 2,
  backupPath: `Приложения/yamapper/backups/2026-12-26/mass-${operationId}.json`,
  ...overrides,
})

beforeEach(async () => {
  await browser.storage.local.clear()
})

describe('geometry_clipboard/history', () => {
  it('хранит историю в storage.local и отдаёт последнюю операцию партии', async () => {
    await saveMassOperation(makeRecord('op-1', { createdAt: 100 }))
    await saveMassOperation(makeRecord('op-2', { createdAt: 200, kind: 'duplicate' }))
    await saveMassOperation(
      makeRecord('op-other', { batchId: 'batch-2', createdAt: 300, kind: 'paste' }),
    )

    const history = await readMassOperations()
    expect(history.map((entry) => entry.operationId)).toEqual(['op-other', 'op-2', 'op-1'])
    expect((await getLastUndoableMassOperation('batch-1'))?.operationId).toBe('op-2')
    expect((await getLastUndoableMassOperation())?.operationId).toBe('op-other')
    expect((await findMassOperation('op-1'))?.kind).toBe('shift')
    expect(toMassOperationSummary(makeRecord('op-2'))).toEqual({
      operationId: 'op-2',
      kind: 'shift',
      batchId: 'batch-1',
      date: '2026-12-26',
      createdAt: 100,
      affectedCount: 2,
    })
  })

  it('помечает операцию отменённой и предлагает предыдущую', async () => {
    await saveMassOperation(makeRecord('op-1', { createdAt: 100 }))
    await saveMassOperation(makeRecord('op-2', { createdAt: 200 }))

    const updated = await markMassOperationUndone('op-2', 500)
    expect(updated?.undoneAt).toBe(500)
    expect((await findMassOperation('op-2'))?.undoneAt).toBe(500)
    expect((await getLastUndoableMassOperation('batch-1'))?.operationId).toBe('op-1')
  })

  it('переживает перезапуск и ограничивает историю двадцатью записями', async () => {
    for (let index = 0; index < 25; index += 1) {
      await saveMassOperation(makeRecord(`op-${index}`, { createdAt: index }))
    }
    await removeMassOperation('op-24')

    const raw = await browser.storage.local.get(MASS_OPERATIONS_STORAGE_KEY)
    expect(Array.isArray(raw[MASS_OPERATIONS_STORAGE_KEY])).toBe(true)
    const history = await readMassOperations()
    expect(history).toHaveLength(19)
    expect(history[0]?.operationId).toBe('op-23')
  })
})
