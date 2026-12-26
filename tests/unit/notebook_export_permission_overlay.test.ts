// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import { browser } from 'wxt/browser'
import {
  destroyNotebookExportPermissionOverlay,
  NOTEBOOK_EXPORT_PERMISSION_OVERLAY_ID,
  syncNotebookExportPermissionOverlay,
} from '@/lib/notebook_export/permission_overlay'
import {
  NOTES_PERMISSION_CLICKED_MESSAGE,
  NOTES_PERMISSION_GRANTED_MESSAGE,
} from '@/lib/notes_permission/protocol'
import { getURL } from '@/tests/setup/browser_mock'

const getOverlay = (): HTMLIFrameElement | null =>
  document.getElementById(NOTEBOOK_EXPORT_PERMISSION_OVERLAY_ID) as HTMLIFrameElement | null

const createButton = (): HTMLButtonElement => {
  const button = document.createElement('button')
  button.id = 'nmapNotebookExportButton'
  document.body.appendChild(button)
  return button
}

const emitFromOverlay = (data: Record<string, unknown>): void => {
  window.dispatchEvent(
    new MessageEvent('message', {
      data,
      source: getOverlay()?.contentWindow ?? null,
    }),
  )
}

describe('оверлей разрешений кнопки экспорта из Блокнота', () => {
  let onResolved: Mock<() => void>

  beforeEach(() => {
    onResolved = vi.fn()
    getURL.mockReturnValue('about:blank')
  })

  afterEach(() => {
    destroyNotebookExportPermissionOverlay()
    document.body.replaceChildren()
    vi.restoreAllMocks()
  })

  it('появляется над кнопкой, пока разрешений Яндекса нет', async () => {
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ granted: false } as never)
    syncNotebookExportPermissionOverlay(createButton(), {
      getLabel: () => 'Экспорт из Блокнота',
      onResolved,
    })

    await vi.waitFor(() => expect(getOverlay()).not.toBeNull())
    expect(getOverlay()?.src).toBe('about:blank')
  })

  it('после клика и выдачи разрешений снимается и открывает экспорт', async () => {
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ granted: false } as never)
    syncNotebookExportPermissionOverlay(createButton(), {
      getLabel: () => 'Экспорт из Блокнота',
      onResolved,
    })
    await vi.waitFor(() => expect(getOverlay()).not.toBeNull())

    emitFromOverlay({ action: NOTES_PERMISSION_CLICKED_MESSAGE })
    emitFromOverlay({ action: NOTES_PERMISSION_GRANTED_MESSAGE })

    expect(getOverlay()).toBeNull()
    expect(onResolved).toHaveBeenCalledOnce()
  })
})
