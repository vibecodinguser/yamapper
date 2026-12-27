// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import {
  handleGetLastMassOperation,
  handleMassDuplicateBatch,
  handleMassPasteBatch,
  handleMassShiftBatch,
  handleUndoMassOperation,
} from '@/lib/background/geometry_clipboard_handlers'
import { saveMassOperation } from '@/lib/geometry_clipboard/history'

const untrusted = { tab: { url: 'https://example.com/' } }
const trustedPanel = () => ({
  url: browser.runtime.getURL('/polygon-upload.html'),
})

beforeEach(async () => {
  await browser.storage.local.clear()
})

describe('background: обработчики массовых операций', () => {
  it('отклоняет запросы от недоверенных отправителей', () => {
    const getResponse = vi.fn()
    const shiftResponse = vi.fn()
    const duplicateResponse = vi.fn()
    const pasteResponse = vi.fn()
    const undoResponse = vi.fn()

    handleGetLastMassOperation({}, untrusted, getResponse)
    handleMassShiftBatch({ batchId: 'batch-1', dx: 1, dy: 0 }, untrusted, shiftResponse)
    handleMassDuplicateBatch({ batchId: 'batch-1' }, untrusted, duplicateResponse)
    handleMassPasteBatch({ batchId: 'batch-1' }, untrusted, pasteResponse)
    handleUndoMassOperation({ operationId: 'op-1' }, untrusted, undoResponse)

    expect(getResponse).toHaveBeenCalledWith({ ok: false, operation: null })
    expect(shiftResponse).toHaveBeenCalledWith(
      expect.objectContaining({ ok: false, code: 'FAILED' }),
    )
    expect(duplicateResponse).toHaveBeenCalledWith(
      expect.objectContaining({ ok: false, code: 'FAILED' }),
    )
    expect(pasteResponse).toHaveBeenCalledWith(
      expect.objectContaining({ ok: false, code: 'FAILED' }),
    )
    expect(undoResponse).toHaveBeenCalledWith(
      expect.objectContaining({ ok: false, code: 'FAILED' }),
    )
  })

  it('отдаёт последнюю операцию партии доверенной панели', async () => {
    await saveMassOperation({
      operationId: 'op-1',
      kind: 'shift',
      batchId: 'batch-1',
      date: '2026-12-26',
      createdAt: 100,
      affectedCount: 2,
      backupPath: 'backups/mass-op-1.json',
    })
    await saveMassOperation({
      operationId: 'op-2',
      kind: 'paste',
      batchId: 'batch-2',
      date: '2026-12-26',
      createdAt: 200,
      affectedCount: 1,
      backupPath: 'backups/mass-op-2.json',
    })

    const response = vi.fn()
    handleGetLastMassOperation({ batchId: 'batch-1' }, trustedPanel(), response)

    await vi.waitFor(() =>
      expect(response).toHaveBeenCalledWith({
        ok: true,
        operation: {
          operationId: 'op-1',
          kind: 'shift',
          batchId: 'batch-1',
          date: '2026-12-26',
          createdAt: 100,
          affectedCount: 2,
        },
      }),
    )
  })
})
