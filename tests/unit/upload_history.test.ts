// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import {
  findUploadBatch,
  getLastUndoableBatch,
  markUploadBatchUndone,
  readUploadHistory,
  saveUploadBatch,
  toUploadBatchSummary,
  UPLOAD_HISTORY_STORAGE_KEY,
  type UploadBatchRecord,
} from '@/lib/upload_history'

const makeBatch = (
  batchId: string,
  overrides: Partial<UploadBatchRecord> = {},
): UploadBatchRecord => ({
  batchId,
  date: '2026-12-26',
  files: ['area.geojson'],
  objectCount: 1,
  objectIds: [`object-${batchId}`],
  createdAt: 100,
  backupPath: `Приложения/yamapper/backups/2026-12-26/${batchId}.json`,
  ...overrides,
})

beforeEach(async () => {
  await browser.storage.local.clear()
})

describe('upload_history', () => {
  it('сохраняет историю в storage.local и отдаёт последнюю партию', async () => {
    await saveUploadBatch(makeBatch('first', { createdAt: 100 }))
    await saveUploadBatch(makeBatch('second', { createdAt: 200, files: ['two.geojson'] }))

    const history = await readUploadHistory()
    expect(history.map((batch) => batch.batchId)).toEqual(['second', 'first'])

    const last = await getLastUndoableBatch()
    expect(last?.batchId).toBe('second')
    expect(last && toUploadBatchSummary(last)).toEqual({
      batchId: 'second',
      date: '2026-12-26',
      files: ['two.geojson'],
      objectCount: 1,
      createdAt: 200,
    })
  })

  it('помечает партию отменённой и предлагает к отмене предыдущую', async () => {
    await saveUploadBatch(makeBatch('first', { createdAt: 100 }))
    await saveUploadBatch(makeBatch('second', { createdAt: 200 }))

    const updated = await markUploadBatchUndone('second', 500)

    expect(updated?.undoneAt).toBe(500)
    expect((await findUploadBatch('second'))?.undoneAt).toBe(500)
    expect((await getLastUndoableBatch())?.batchId).toBe('first')
  })

  it('переживает перезапуск: данные читаются из storage.local, а не из памяти', async () => {
    await saveUploadBatch(makeBatch('persisted'))
    const raw = await browser.storage.local.get(UPLOAD_HISTORY_STORAGE_KEY)
    expect(Array.isArray(raw[UPLOAD_HISTORY_STORAGE_KEY])).toBe(true)
    expect((await getLastUndoableBatch())?.batchId).toBe('persisted')
  })

  it('ограничивает историю двадцатью последними партиями', async () => {
    for (let index = 0; index < 25; index += 1) {
      await saveUploadBatch(makeBatch(`batch-${index}`, { createdAt: index }))
    }

    const history = await readUploadHistory()
    expect(history).toHaveLength(20)
    expect(history[0]?.batchId).toBe('batch-24')
    expect(history[19]?.batchId).toBe('batch-5')
  })
})
