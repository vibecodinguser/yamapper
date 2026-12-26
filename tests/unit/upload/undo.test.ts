import { describe, expect, it, vi } from 'vitest'
import { undoLastUpload } from '@/lib/upload/undo'
import type { UploadBatchRecord } from '@/lib/upload_history'

const baseBatch = (overrides: Partial<UploadBatchRecord> = {}): UploadBatchRecord => ({
  batchId: 'batch-1',
  date: '2026-12-26',
  files: ['area.geojson'],
  objectCount: 2,
  objectIds: ['own-1', 'own-2'],
  createdAt: 100,
  backupPath: 'Приложения/yamapper/backups/2026-12-26/batch-1.json',
  ...overrides,
})

const baseAccess = async () => ({ ok: true as const, token: 'token', userId: '1' })

describe('undoLastUpload', () => {
  it('удаляет только объекты партии, сохраняя чужие правки и отмечает отмену', async () => {
    const uploadIndexJson = vi.fn(async () => {})
    const markUploadBatchUndone = vi.fn(async () => baseBatch({ undoneAt: 200 }))
    const currentIndex = {
      paths: {
        'own-1': [[37.1, 55.1]],
        foreign: [[37.2, 55.2]],
      },
      points: {
        'own-1': { coords: [37.1, 55.1] as [number, number], desc: 'Свой' },
        'own-2': { coords: [37.3, 55.3] as [number, number], desc: 'Свой 2' },
        foreign: { coords: [37.2, 55.2] as [number, number], desc: 'Чужой' },
      },
    }
    const result = await undoLastUpload({
      batchId: 'batch-1',
      locale: 'ru',
      deps: {
        resolveDiskAccess: baseAccess,
        findUploadBatch: async () => baseBatch(),
        readIndexJson: async () => ({ data: currentIndex, revision: 'rev:1' }),
        getIndexJsonRevision: async () => 'rev:1',
        uploadIndexJson,
        markUploadBatchUndone,
      },
    })

    expect(result).toMatchObject({ ok: true, removedCount: 2 })
    expect(result.message).toBe('Загрузка отменена: удалено объектов: 2')
    expect(uploadIndexJson).toHaveBeenCalledWith({
      token: 'token',
      targetDate: '2026-12-26',
      data: {
        paths: { foreign: [[37.2, 55.2]] },
        points: { foreign: { coords: [37.2, 55.2], desc: 'Чужой' } },
      },
    })
    expect(markUploadBatchUndone).toHaveBeenCalledWith('batch-1')
  })

  it('не трогает index.json при конфликте ревизии', async () => {
    const uploadIndexJson = vi.fn(async () => {})
    const markUploadBatchUndone = vi.fn(async () => null)
    const result = await undoLastUpload({
      batchId: 'batch-1',
      locale: 'ru',
      deps: {
        resolveDiskAccess: baseAccess,
        findUploadBatch: async () => baseBatch(),
        readIndexJson: async () => ({ data: { paths: {}, points: {} }, revision: 'rev:1' }),
        getIndexJsonRevision: async () => 'rev:2',
        uploadIndexJson,
        markUploadBatchUndone,
      },
    })

    expect(result).toMatchObject({ ok: false, code: 'INDEX_CONFLICT' })
    expect(result.message).toContain('Повторите')
    expect(uploadIndexJson).not.toHaveBeenCalled()
    expect(markUploadBatchUndone).not.toHaveBeenCalled()
  })

  it('сообщает, когда отменять нечего или нет доступа', async () => {
    const none = await undoLastUpload({
      locale: 'ru',
      deps: {
        resolveDiskAccess: baseAccess,
        getLastUndoableBatch: async () => null,
      },
    })
    const auth = await undoLastUpload({
      batchId: 'batch-1',
      locale: 'ru',
      deps: {
        resolveDiskAccess: async () => ({ ok: false, error: 'PERMISSION_REQUIRED' }),
      },
    })

    expect(none).toEqual({
      ok: false,
      code: 'NO_BATCH',
      message: 'Нет загрузки для отмены',
    })
    expect(auth).toMatchObject({ ok: false, code: 'PERMISSION_REQUIRED' })
    expect(auth.message).toContain('Яндекс.Диску')
  })
})
