import { describe, expect, it, vi } from 'vitest'
import {
  handleGetLastUploadBatch,
  handleUndoLastUpload,
} from '@/lib/background/upload_history_handlers'

const sendResponse = () => vi.fn()

describe('background: обработчики истории загрузок', () => {
  it('отклоняет запросы от недоверенных отправителей', () => {
    const getResponse = sendResponse()
    const undoResponse = sendResponse()

    handleGetLastUploadBatch({}, { tab: { url: 'https://example.com/' } }, getResponse)
    handleUndoLastUpload(
      { batchId: 'batch-1' },
      { tab: { url: 'https://example.com/' } },
      undoResponse,
    )

    expect(getResponse).toHaveBeenCalledWith({ ok: false, batch: null })
    expect(undoResponse).toHaveBeenCalledWith({ ok: false, code: 'FAILED' })
  })
})
