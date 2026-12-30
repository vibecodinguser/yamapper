import { describe, expect, it, vi } from 'vitest'
import {
  handleDownloadNotebookIndex,
  loadNotebookIndexForExport,
} from '@/lib/background/notebook_export_service'
import { ProcessingError } from '@/lib/errors'
import { AUTH_REQUIRED, PERMISSION_REQUIRED } from '@/lib/notes/storage/errors'
import { EXTENSION_ID } from '@/tests/setup/browser_mock'

const index = { paths: {}, points: {} }

describe('background: чтение index.json для экспорта', () => {
  it('отклоняет некорректную дату, не обращаясь к Диску', async () => {
    const access = vi.fn()
    const download = vi.fn()

    const response = await loadNotebookIndexForExport({
      targetDate: '26-12-2026',
      deps: { resolveDiskAccess: access, downloadIndexJson: download },
    })

    expect(response).toEqual({ ok: false, code: 'INVALID_DATE' })
    expect(access).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
  })

  it('передаёт отказ доступа как PERMISSION_REQUIRED или AUTH_REQUIRED', async () => {
    const permission = await loadNotebookIndexForExport({
      targetDate: '2026-12-26',
      deps: {
        resolveDiskAccess: async () => ({ ok: false, error: PERMISSION_REQUIRED }),
        downloadIndexJson: vi.fn(),
      },
    })
    const auth = await loadNotebookIndexForExport({
      targetDate: '2026-12-26',
      deps: {
        resolveDiskAccess: async () => ({ ok: false, error: AUTH_REQUIRED }),
        downloadIndexJson: vi.fn(),
      },
    })

    expect(permission).toEqual({ ok: false, code: 'PERMISSION_REQUIRED' })
    expect(auth).toEqual({ ok: false, code: 'AUTH_REQUIRED' })
  })

  it('сообщает NOT_FOUND, если записи на дату нет', async () => {
    const response = await loadNotebookIndexForExport({
      targetDate: '2026-12-26',
      deps: {
        resolveDiskAccess: async () => ({ ok: true, token: 'token', userId: '1' }),
        downloadIndexJson: async () => null,
      },
    })

    expect(response).toEqual({ ok: false, code: 'NOT_FOUND' })
  })

  it('возвращает данные index.json только на чтение', async () => {
    const download = vi.fn(async () => index)
    const response = await loadNotebookIndexForExport({
      targetDate: '2026-12-26',
      deps: {
        resolveDiskAccess: async () => ({ ok: true, token: 'token', userId: '1' }),
        downloadIndexJson: download,
      },
    })

    expect(download).toHaveBeenCalledWith({ token: 'token', targetDate: '2026-12-26' })
    expect(response).toEqual({ ok: true, data: index })
  })

  it('превращает протухший токен в AUTH_REQUIRED, остальные ставки — в FAILED', async () => {
    const expired = await loadNotebookIndexForExport({
      targetDate: '2026-12-26',
      deps: {
        resolveDiskAccess: async () => ({ ok: true, token: 'token', userId: '1' }),
        downloadIndexJson: async () => {
          throw new ProcessingError(AUTH_REQUIRED, 'expired')
        },
      },
    })
    const failed = await loadNotebookIndexForExport({
      targetDate: '2026-12-26',
      deps: {
        resolveDiskAccess: async () => ({ ok: true, token: 'token', userId: '1' }),
        downloadIndexJson: async () => {
          throw new Error('network down')
        },
      },
    })

    expect(expired).toEqual({ ok: false, code: 'AUTH_REQUIRED' })
    expect(failed).toEqual({ ok: false, code: 'FAILED', message: 'network down' })
  })

  it('принимает запрос от content script на карте, а не только от панели', async () => {
    const sendResponse = vi.fn()
    const handled = handleDownloadNotebookIndex(
      { action: 'downloadNotebookIndex', targetDate: '26-12-2026' },
      {
        id: EXTENSION_ID,
        tab: { id: 1, url: 'https://n.maps.yandex.ru/#!/object/1' },
      },
      sendResponse,
    )

    expect(handled).toBe(true)
    await vi.waitFor(() =>
      expect(sendResponse).toHaveBeenCalledWith({ ok: false, code: 'INVALID_DATE' }),
    )
  })

  it('отклоняет запрос от чужой вкладки', () => {
    const sendResponse = vi.fn()
    handleDownloadNotebookIndex(
      { action: 'downloadNotebookIndex', targetDate: '2026-12-26' },
      { id: EXTENSION_ID, tab: { id: 1, url: 'https://example.com/' } },
      sendResponse,
    )

    expect(sendResponse).toHaveBeenCalledWith({ ok: false, code: 'FAILED' })
  })
})
