import { describe, expect, it, vi } from 'vitest'
import { createNmapOutputTemplate } from '@/lib/nmap_index'
import { uploadProcessedFilesToYandexDisk } from '@/lib/upload/yandex_upload'

const makeResult = (id: string, description = id) => ({
  paths: {
    [id]: [
      [37.6, 55.7],
      [37.7, 55.8],
    ],
  },
  points: { [id]: { coords: [37.6, 55.7] as [number, number], desc: description } },
  metadata: [],
})

const baseAccess = async () => ({ ok: true as const, token: 'token', userId: '1' })

describe('uploadProcessedFilesToYandexDisk: ревизия, бэкап и история', () => {
  it('сохраняет снимок до записи, историю партии и возвращает её сводку', async () => {
    const existing = createNmapOutputTemplate()
    existing.paths.existing = [[37.1, 55.1]]
    existing.points.existing = { coords: [37.1, 55.1], desc: 'Старый объект' }
    const readIndexJson = vi.fn(async () => ({ data: existing, revision: 'revision:1' }))
    const getIndexJsonRevision = vi.fn(async () => 'revision:1')
    const uploadIndexJson = vi.fn(async () => {})
    const saveUploadBackup = vi.fn(
      async () => 'Приложения/yamapper/backups/2026-12-26/batch-1.json',
    )
    const saveUploadBatch = vi.fn(async () => {})

    const result = await uploadProcessedFilesToYandexDisk({
      files: [
        { name: 'first.geojson', result: makeResult('new-1') },
        { name: 'second.geojson', result: makeResult('new-2') },
      ],
      targetDate: '2026-12-26',
      locale: 'ru',
      deps: {
        resolveDiskAccess: baseAccess,
        verifyDiskAccess: vi.fn(async () => {}),
        ensureUploadFolder: vi.fn(async () => {}),
        readIndexJson,
        getIndexJsonRevision,
        uploadIndexJson,
        saveUploadBackup,
        saveUploadBatch,
        newBatchId: () => 'batch-1',
        now: () => 777,
      },
    })

    expect(result.ok).toBe(true)
    expect(saveUploadBackup).toHaveBeenCalledWith({
      token: 'token',
      targetDate: '2026-12-26',
      batchId: 'batch-1',
      data: existing,
    })
    expect(saveUploadBackup.mock.invocationCallOrder[0]).toBeLessThan(
      uploadIndexJson.mock.invocationCallOrder[0] ?? 0,
    )
    expect(saveUploadBatch).toHaveBeenCalledWith({
      batchId: 'batch-1',
      date: '2026-12-26',
      files: ['first.geojson', 'second.geojson'],
      objectCount: 2,
      objectIds: ['new-1', 'new-2'],
      createdAt: 777,
      backupPath: 'Приложения/yamapper/backups/2026-12-26/batch-1.json',
    })
    expect(result.batch).toEqual({
      batchId: 'batch-1',
      date: '2026-12-26',
      files: ['first.geojson', 'second.geojson'],
      objectCount: 2,
      createdAt: 777,
    })
  })

  it('не записывает index.json, если ревизия изменилась после чтения', async () => {
    const saveUploadBackup = vi.fn(async () => 'backup')
    const uploadIndexJson = vi.fn(async () => {})
    const saveUploadBatch = vi.fn(async () => {})

    const result = await uploadProcessedFilesToYandexDisk({
      files: [{ name: 'first.geojson', result: makeResult('new-1') }],
      targetDate: '2026-12-26',
      locale: 'ru',
      deps: {
        resolveDiskAccess: baseAccess,
        verifyDiskAccess: vi.fn(async () => {}),
        ensureUploadFolder: vi.fn(async () => {}),
        readIndexJson: async () => ({ data: null, revision: null }),
        getIndexJsonRevision: async () => 'revision:2',
        uploadIndexJson,
        saveUploadBackup,
        saveUploadBatch,
      },
    })

    expect(result.ok).toBe(false)
    expect(result.logs.at(-1)).toMatchObject({
      level: 'error',
      code: 'INDEX_CONFLICT',
    })
    expect(uploadIndexJson).not.toHaveBeenCalled()
    expect(saveUploadBackup).not.toHaveBeenCalled()
    expect(saveUploadBatch).not.toHaveBeenCalled()
  })

  it('перечитывает index.json и повторяет запись после конфликта ревизии', async () => {
    const readIndexJson = vi
      .fn()
      .mockResolvedValueOnce({ data: null, revision: 'revision:1' })
      .mockResolvedValueOnce({ data: createNmapOutputTemplate(), revision: 'revision:2' })
    const getIndexJsonRevision = vi
      .fn()
      .mockResolvedValueOnce('revision:2')
      .mockResolvedValueOnce('revision:2')
    const uploadIndexJson = vi.fn(async () => {})
    const saveUploadBackup = vi.fn(async () => 'backup')

    const result = await uploadProcessedFilesToYandexDisk({
      files: [{ name: 'first.geojson', result: makeResult('new-1') }],
      targetDate: '2026-12-26',
      locale: 'ru',
      deps: {
        resolveDiskAccess: baseAccess,
        verifyDiskAccess: vi.fn(async () => {}),
        ensureUploadFolder: vi.fn(async () => {}),
        readIndexJson,
        getIndexJsonRevision,
        uploadIndexJson,
        saveUploadBackup,
        saveUploadBatch: vi.fn(async () => {}),
      },
    })

    expect(result.ok).toBe(true)
    expect(readIndexJson).toHaveBeenCalledTimes(2)
    expect(saveUploadBackup).toHaveBeenCalledTimes(1)
    expect(uploadIndexJson).toHaveBeenCalledTimes(1)
  })

  it('не пишет index.json, если не удалось сохранить резервную копию', async () => {
    const uploadIndexJson = vi.fn(async () => {})
    const result = await uploadProcessedFilesToYandexDisk({
      files: [{ name: 'first.geojson', result: makeResult('new-1') }],
      targetDate: '2026-12-26',
      locale: 'ru',
      deps: {
        resolveDiskAccess: baseAccess,
        verifyDiskAccess: vi.fn(async () => {}),
        ensureUploadFolder: vi.fn(async () => {}),
        readIndexJson: async () => ({ data: null, revision: null }),
        getIndexJsonRevision: async () => null,
        uploadIndexJson,
        saveUploadBackup: async () => {
          throw new Error('backup failed')
        },
        saveUploadBatch: vi.fn(async () => {}),
      },
    })

    expect(result.ok).toBe(false)
    expect(result.logs.at(-1)?.message).toBe('Не удалось сохранить резервную копию index.json')
    expect(uploadIndexJson).not.toHaveBeenCalled()
  })
})
