import { describe, expect, it, vi } from 'vitest'
import {
  duplicateUploadBatch,
  type MassOperationDeps,
  pasteClipboardIntoBatch,
  shiftUploadBatch,
  undoMassOperation,
} from '@/lib/geometry_clipboard/batch_ops'
import {
  GEOMETRY_CLIPBOARD_VERSION,
  type GeometryClipboard,
  type MassOperationRecord,
} from '@/lib/geometry_clipboard/types'
import type { NmapIndex } from '@/lib/nmap_index'
import type { UploadBatchRecord } from '@/lib/upload_history'

const batch = (overrides: Partial<UploadBatchRecord> = {}): UploadBatchRecord => ({
  batchId: 'batch-1',
  date: '2026-12-26',
  files: ['area.geojson'],
  objectCount: 2,
  objectIds: ['own-1', 'own-2'],
  createdAt: 100,
  backupPath: 'Приложения/yamapper/backups/2026-12-26/batch-1.json',
  ...overrides,
})

const makeIndex = (): NmapIndex => ({
  paths: {
    'own-1': [
      [37.5, 55.7],
      [37.51, 55.71],
    ],
    foreign: [
      [37.0, 55.0],
      [37.01, 55.01],
    ],
  },
  points: {
    'own-1': { coords: [37.5, 55.7], desc: 'Свой контур' },
    'own-2': { coords: [37.6, 55.8], desc: 'Своя точка' },
    foreign: { coords: [37.0, 55.0], desc: 'Чужой' },
  },
})

const clipboard = (): GeometryClipboard => ({
  version: GEOMETRY_CLIPBOARD_VERSION,
  copiedAt: 100,
  parts: [
    {
      coordinates: [
        [37.7, 55.9],
        [37.71, 55.91],
      ],
      name: null,
    },
  ],
})

type DepsSpies = {
  uploadBackup: ReturnType<typeof vi.fn>
  downloadBackup: ReturnType<typeof vi.fn>
  uploadIndexJson: ReturnType<typeof vi.fn>
  saveMassOperation: ReturnType<typeof vi.fn>
  markMassOperationUndone: ReturnType<typeof vi.fn>
  readIndexJson: ReturnType<typeof vi.fn>
  getIndexJsonRevision: ReturnType<typeof vi.fn>
}

const makeDeps = (
  overrides: Partial<MassOperationDeps> = {},
  index: NmapIndex = makeIndex(),
  revision = 'rev:1',
): { deps: MassOperationDeps; spies: DepsSpies } => {
  const spies: DepsSpies = {
    uploadBackup: vi.fn(async () => {}),
    downloadBackup: vi.fn(async () => null),
    uploadIndexJson: vi.fn(async () => {}),
    saveMassOperation: vi.fn(async () => {}),
    markMassOperationUndone: vi.fn(async () => null),
    readIndexJson: vi.fn(async () => ({ data: index, revision })),
    getIndexJsonRevision: vi.fn(async () => revision),
  }

  return {
    deps: {
      resolveDiskAccess: async () => ({ ok: true, token: 'token', userId: '1' }),
      findUploadBatch: async () => batch(),
      readClipboard: async () => clipboard(),
      newOperationId: () => 'op-1',
      newObjectId: () => crypto.randomUUID(),
      ...spies,
      ...overrides,
    },
    spies,
  }
}

describe('geometry_clipboard/batch_ops', () => {
  it('сдвигает только объекты партии, кладёт снимок и пишет историю', async () => {
    const { deps, spies } = makeDeps()
    const result = await shiftUploadBatch({
      batchId: 'batch-1',
      dx: 0,
      dy: 1000,
      locale: 'ru',
      deps,
    })

    expect(result).toMatchObject({ ok: true, kind: 'shift', affectedCount: 2 })
    expect(result.ok && result.message).toBe('Партия сдвинута: объектов — 2')

    const uploaded = spies.uploadIndexJson.mock.calls[0][0] as {
      data: NmapIndex
      token: string
      targetDate?: string
    }
    expect(uploaded.token).toBe('token')
    expect(uploaded.targetDate).toBe('2026-12-26')
    expect(uploaded.data.paths?.foreign).toEqual(makeIndex().paths?.foreign)
    expect(uploaded.data.points?.foreign).toEqual(makeIndex().points?.foreign)
    expect(uploaded.data.paths?.['own-1']?.[0][1]).toBeGreaterThan(55.7)
    expect(uploaded.data.points?.['own-2']?.coords[1]).toBeGreaterThan(55.8)

    const backupCall = spies.uploadBackup.mock.calls[0][0] as {
      logicalPath: string
      body: string
      contentType: string
    }
    expect(backupCall.logicalPath).toContain('mass-op-1')
    expect(backupCall.contentType).toBe('application/json')
    const backup = JSON.parse(backupCall.body) as {
      version: number
      snapshot: { paths: Record<string, number[][]> }
    }
    expect(backup.version).toBe(1)
    expect(backup.snapshot.paths['own-1']).toEqual(makeIndex().paths?.['own-1'])

    const record = spies.saveMassOperation.mock.calls[0][0] as MassOperationRecord
    expect(record).toMatchObject({
      operationId: 'op-1',
      kind: 'shift',
      batchId: 'batch-1',
      affectedCount: 2,
    })
  })

  it('не пишет index.json при конфликте ревизии', async () => {
    const { deps, spies } = makeDeps({ getIndexJsonRevision: vi.fn(async () => 'rev:2') })
    const result = await shiftUploadBatch({
      batchId: 'batch-1',
      dx: 10,
      dy: 0,
      locale: 'ru',
      deps,
    })

    expect(result).toMatchObject({ ok: false, code: 'INDEX_CONFLICT' })
    expect(spies.uploadBackup).not.toHaveBeenCalled()
    expect(spies.uploadIndexJson).not.toHaveBeenCalled()
    expect(spies.saveMassOperation).not.toHaveBeenCalled()
  })

  it('дублирует партию с новыми id и отменяет добавленные объекты', async () => {
    let counter = 0
    const newObjectId = () => {
      counter += 1
      return `dup-${counter}`
    }
    const { deps, spies } = makeDeps({ newObjectId })
    const result = await duplicateUploadBatch({
      batchId: 'batch-1',
      dx: 0,
      dy: 0,
      locale: 'ru',
      deps,
    })

    expect(result).toMatchObject({ ok: true, kind: 'duplicate', affectedCount: 2 })
    const uploaded = spies.uploadIndexJson.mock.calls[0][0] as { data: NmapIndex }
    expect(uploaded.data.paths?.['dup-1']).toEqual(makeIndex().paths?.['own-1'])
    expect(uploaded.data.points?.['dup-2']).toEqual(makeIndex().points?.['own-2'])
    expect(uploaded.data.paths?.['own-1']).toEqual(makeIndex().paths?.['own-1'])

    const backupBody = (spies.uploadBackup.mock.calls[0][0] as { body: string }).body
    const record = spies.saveMassOperation.mock.calls[0][0] as MassOperationRecord
    const afterDuplicate = uploaded.data

    const undoSpies = makeDeps({
      downloadBackup: vi.fn(async () => backupBody),
      findMassOperation: vi.fn(async () => record),
      readIndexJson: vi.fn(async () => ({ data: afterDuplicate, revision: 'rev:1' })),
      getIndexJsonRevision: vi.fn(async () => 'rev:1'),
    })
    const undoResult = await undoMassOperation({
      operationId: record.operationId,
      locale: 'ru',
      deps: undoSpies.deps,
    })

    expect(undoResult).toMatchObject({ ok: true, affectedCount: 2 })
    const undoUpload = undoSpies.spies.uploadIndexJson.mock.calls[0][0] as { data: NmapIndex }
    expect(undoUpload.data.paths?.['dup-1']).toBeUndefined()
    expect(undoUpload.data.points?.['dup-2']).toBeUndefined()
    expect(undoUpload.data.paths?.foreign).toEqual(makeIndex().paths?.foreign)
    expect(undoSpies.spies.markMassOperationUndone).toHaveBeenCalledWith('op-1')
  })

  it('вставляет буфер в партию с новыми id и сдвигом', async () => {
    const { deps, spies } = makeDeps({ newObjectId: () => 'paste-1' })
    const result = await pasteClipboardIntoBatch({
      batchId: 'batch-1',
      dx: 0,
      dy: 1000,
      locale: 'ru',
      deps,
    })

    expect(result).toMatchObject({ ok: true, kind: 'paste', affectedCount: 1 })
    const uploaded = spies.uploadIndexJson.mock.calls[0][0] as { data: NmapIndex }
    expect(uploaded.data.paths?.['paste-1']?.[0][1]).toBeGreaterThan(55.9)
    expect(uploaded.data.points?.['paste-1']?.desc).toBe('')
  })

  it('сообщает о пустом буфере, нулевом сдвиге и отсутствии партии', async () => {
    const emptyClipboard = makeDeps({ readClipboard: async () => null })
    const emptyResult = await pasteClipboardIntoBatch({
      batchId: 'batch-1',
      locale: 'ru',
      deps: emptyClipboard.deps,
    })
    expect(emptyResult).toMatchObject({ ok: false, code: 'CLIPBOARD_EMPTY' })

    const zeroShift = makeDeps()
    const zeroResult = await shiftUploadBatch({
      batchId: 'batch-1',
      dx: 0,
      dy: 0,
      locale: 'ru',
      deps: zeroShift.deps,
    })
    expect(zeroResult).toMatchObject({ ok: false, code: 'INVALID_SHIFT' })

    const noBatch = makeDeps({ findUploadBatch: async () => null })
    const noBatchResult = await shiftUploadBatch({
      batchId: 'missing',
      dx: 10,
      dy: 0,
      locale: 'ru',
      deps: noBatch.deps,
    })
    expect(noBatchResult).toMatchObject({ ok: false, code: 'NO_BATCH' })
  })

  it('отменяет сдвиг, возвращая снимок объектов партии', async () => {
    const original = makeIndex()
    const backupBody = JSON.stringify({
      version: 1,
      snapshot: {
        paths: { 'own-1': original.paths?.['own-1'] },
        points: {
          'own-1': original.points?.['own-1'],
          'own-2': original.points?.['own-2'],
        },
      },
    })
    const shifted: NmapIndex = {
      paths: {
        ...original.paths,
        'own-1': [
          [37.5, 55.8],
          [37.51, 55.81],
        ],
      },
      points: {
        ...original.points,
        'own-1': { coords: [37.5, 55.8], desc: 'Свой контур' },
        'own-2': { coords: [37.6, 55.9], desc: 'Своя точка' },
      },
    }
    const record: MassOperationRecord = {
      operationId: 'op-1',
      kind: 'shift',
      batchId: 'batch-1',
      date: '2026-12-26',
      createdAt: 100,
      affectedCount: 2,
      backupPath: 'Приложения/yamapper/backups/2026-12-26/mass-op-1.json',
    }
    const { deps, spies } = makeDeps({
      downloadBackup: vi.fn(async () => backupBody),
      findMassOperation: vi.fn(async () => record),
      readIndexJson: vi.fn(async () => ({ data: shifted, revision: 'rev:1' })),
      getIndexJsonRevision: vi.fn(async () => 'rev:1'),
    })

    const result = await undoMassOperation({
      operationId: 'op-1',
      locale: 'ru',
      deps,
    })

    expect(result).toMatchObject({ ok: true, affectedCount: 2 })
    expect(result.ok && result.message).toBe('Массовая операция отменена: объектов — 2')
    const uploaded = spies.uploadIndexJson.mock.calls[0][0] as { data: NmapIndex }
    expect(uploaded.data.paths?.['own-1']).toEqual(original.paths?.['own-1'])
    expect(uploaded.data.points?.['own-2']).toEqual(original.points?.['own-2'])
    expect(uploaded.data.points?.foreign).toEqual(original.points?.foreign)
    expect(spies.markMassOperationUndone).toHaveBeenCalledWith('op-1')
  })

  it('не отменяет операцию при конфликте ревизии или без снимка', async () => {
    const record: MassOperationRecord = {
      operationId: 'op-1',
      kind: 'duplicate',
      batchId: 'batch-1',
      date: '',
      createdAt: 100,
      affectedCount: 1,
      backupPath: 'backups/mass-op-1.json',
    }
    const conflict = makeDeps({
      downloadBackup: vi.fn(async () => JSON.stringify({ version: 1, addedIds: ['dup-1'] })),
      findMassOperation: vi.fn(async () => record),
      getIndexJsonRevision: vi.fn(async () => 'rev:2'),
    })
    const conflictResult = await undoMassOperation({
      operationId: 'op-1',
      locale: 'ru',
      deps: conflict.deps,
    })
    expect(conflictResult).toMatchObject({ ok: false, code: 'INDEX_CONFLICT' })
    expect(conflict.spies.uploadIndexJson).not.toHaveBeenCalled()
    expect(conflict.spies.markMassOperationUndone).not.toHaveBeenCalled()

    const missing = makeDeps({
      downloadBackup: vi.fn(async () => null),
      findMassOperation: vi.fn(async () => record),
    })
    const missingResult = await undoMassOperation({
      operationId: 'op-1',
      locale: 'ru',
      deps: missing.deps,
    })
    expect(missingResult).toMatchObject({ ok: false, code: 'FAILED' })
  })

  it('возвращает понятную ошибку доступа и ошибку записи', async () => {
    const permission = makeDeps({
      resolveDiskAccess: async () => ({ ok: false, error: 'PERMISSION_REQUIRED' }),
    })
    const permissionResult = await shiftUploadBatch({
      batchId: 'batch-1',
      dx: 10,
      dy: 0,
      locale: 'ru',
      deps: permission.deps,
    })
    expect(permissionResult).toMatchObject({ ok: false, code: 'PERMISSION_REQUIRED' })
    expect(permissionResult.ok || permissionResult.message).toContain('Яндекс.Диску')

    const broken = makeDeps({
      uploadIndexJson: vi.fn(async () => {
        throw new Error('Диск недоступен')
      }),
    })
    const brokenResult = await shiftUploadBatch({
      batchId: 'batch-1',
      dx: 10,
      dy: 0,
      locale: 'ru',
      deps: broken.deps,
    })
    expect(brokenResult).toMatchObject({ ok: false, code: 'FAILED' })
    expect(brokenResult.ok || brokenResult.message).toContain('Диск недоступен')
    expect(broken.spies.saveMassOperation).not.toHaveBeenCalled()
  })
})
