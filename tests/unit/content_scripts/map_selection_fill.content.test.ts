// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import mapSelectionFillScript from '@/entrypoints/map-selection-fill.content'
import { NMAPS_ORIGIN } from '@/lib/extension_origins'
import {
  createDefaultSelectionFillSettings,
  SELECTION_FILL_DISPOSE_TYPE,
  SELECTION_FILL_MESSAGE_TYPE,
  SELECTION_FILL_STORAGE_KEY,
} from '@/lib/selection_fill'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'
import { createContentScriptContext } from '@/tests/setup/content_script_context'

describe('map-selection-fill.content', () => {
  let ctx: ReturnType<typeof createContentScriptContext>
  const originalHref = window.location.href

  beforeEach(async () => {
    await resetBrowserMocks()
    window.location.href = `${NMAPS_ORIGIN}/`
    ctx = createContentScriptContext()
  })

  afterEach(() => {
    ctx.runInvalidated()
    window.location.href = originalHref
    vi.restoreAllMocks()
  })

  it('при запуске отправляет сохранённые настройки в MAIN-мир', async () => {
    const postMessageSpy = vi.spyOn(window, 'postMessage')

    mapSelectionFillScript.main?.(ctx)

    await vi.waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalledWith(
        { type: SELECTION_FILL_MESSAGE_TYPE, settings: createDefaultSelectionFillSettings() },
        NMAPS_ORIGIN,
      )
    })
  })

  it('отвечает на запрос настроек из MAIN-мира', async () => {
    await browser.storage.local.set({
      [SELECTION_FILL_STORAGE_KEY]: {
        enabled: false,
        color: '#123456',
      },
    })
    const postMessageSpy = vi.spyOn(window, 'postMessage')

    mapSelectionFillScript.main?.(ctx)
    await vi.waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalled()
    })
    postMessageSpy.mockClear()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'nmap:selection-fill-request' },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )

    await vi.waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalledWith(
        {
          type: SELECTION_FILL_MESSAGE_TYPE,
          settings: {
            enabled: false,
            color: '#123456',
          },
        },
        NMAPS_ORIGIN,
      )
    })
  })

  it('при выгрузке расширения просит MAIN-мир убрать заливку', () => {
    mapSelectionFillScript.main?.(ctx)
    const postMessageSpy = vi.spyOn(window, 'postMessage')

    ctx.runInvalidated()

    expect(postMessageSpy).toHaveBeenCalledWith({ type: SELECTION_FILL_DISPOSE_TYPE }, NMAPS_ORIGIN)
  })

  it('пересылает изменения из storage в MAIN-мир', async () => {
    mapSelectionFillScript.main?.(ctx)
    const postMessageSpy = vi.spyOn(window, 'postMessage')

    await browser.storage.local.set({
      [SELECTION_FILL_STORAGE_KEY]: {
        enabled: true,
        color: '#00aa00',
      },
    })

    await vi.waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalledWith(
        {
          type: SELECTION_FILL_MESSAGE_TYPE,
          settings: expect.objectContaining({
            color: '#00aa00',
          }),
        },
        NMAPS_ORIGIN,
      )
    })
  })
})
