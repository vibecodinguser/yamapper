// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import mapAreaMeasureScript from '@/entrypoints/map-area-measure.content'
import {
  AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY,
  AREA_MEASURE_DISPOSE_MESSAGE_TYPE,
  AREA_MEASURE_ENABLED_MESSAGE_TYPE,
  AREA_MEASURE_REQUEST_MESSAGE_TYPE,
} from '@/lib/area_measure'
import { NMAPS_ORIGIN } from '@/lib/extension_origins'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'
import { createContentScriptContext } from '@/tests/setup/content_script_context'

describe('map-area-measure.content', () => {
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

  it('при запуске отправляет в MAIN-мир включённую по умолчанию кнопку', async () => {
    const postMessageSpy = vi.spyOn(window, 'postMessage')

    mapAreaMeasureScript.main?.(ctx)

    await vi.waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalledWith(
        { type: AREA_MEASURE_ENABLED_MESSAGE_TYPE, enabled: true },
        NMAPS_ORIGIN,
      )
    })
  })

  it('пересылает сохранённое состояние и отвечает на запрос', async () => {
    await browser.storage.local.set({ [AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY]: false })
    const postMessageSpy = vi.spyOn(window, 'postMessage')

    mapAreaMeasureScript.main?.(ctx)
    await vi.waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalledWith(
        { type: AREA_MEASURE_ENABLED_MESSAGE_TYPE, enabled: false },
        NMAPS_ORIGIN,
      )
    })
    postMessageSpy.mockClear()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: AREA_MEASURE_REQUEST_MESSAGE_TYPE },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )
    await vi.waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalledWith(
        { type: AREA_MEASURE_ENABLED_MESSAGE_TYPE, enabled: false },
        NMAPS_ORIGIN,
      )
    })
  })

  it('пересылает изменения хранилища и просит убрать кнопку при выгрузке', async () => {
    mapAreaMeasureScript.main?.(ctx)
    const postMessageSpy = vi.spyOn(window, 'postMessage')

    await browser.storage.local.set({ [AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY]: true })
    await vi.waitFor(() => {
      expect(postMessageSpy).toHaveBeenCalledWith(
        { type: AREA_MEASURE_ENABLED_MESSAGE_TYPE, enabled: true },
        NMAPS_ORIGIN,
      )
    })

    ctx.runInvalidated()
    expect(postMessageSpy).toHaveBeenCalledWith(
      { type: AREA_MEASURE_DISPOSE_MESSAGE_TYPE },
      NMAPS_ORIGIN,
    )
  })
})
