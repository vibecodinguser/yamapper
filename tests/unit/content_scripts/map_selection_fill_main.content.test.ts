// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import mapSelectionFillMainScript from '@/entrypoints/map-selection-fill-main.content'
import { NMAPS_ORIGIN } from '@/lib/extension_origins'
import {
  SELECTION_FILL_DISPOSE_TYPE,
  SELECTION_FILL_MESSAGE_TYPE,
  SELECTION_FILL_WINDOW_KEY,
  type SelectionFillSettings,
} from '@/lib/selection_fill'
import { createContentScriptContext } from '@/tests/setup/content_script_context'

const runMain = (): void => {
  mapSelectionFillMainScript.main?.(createContentScriptContext())
}

const settings: SelectionFillSettings = {
  enabled: true,
  color: '#112233',
}

describe('map-selection-fill-main.content', () => {
  beforeEach(() => {
    window.location.href = `${NMAPS_ORIGIN}/`
    delete window[SELECTION_FILL_WINDOW_KEY]
    Reflect.deleteProperty(globalThis, 'webpackChunknmaps')
  })

  afterEach(() => {
    window.dispatchEvent(new Event('pagehide'))
    delete window[SELECTION_FILL_WINDOW_KEY]
    Reflect.deleteProperty(globalThis, 'webpackChunknmaps')
  })

  it('принимает настройки из postMessage', () => {
    runMain()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: SELECTION_FILL_MESSAGE_TYPE, settings },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )

    expect(window[SELECTION_FILL_WINDOW_KEY]).toEqual(settings)
  })

  it('игнорирует сообщения с чужим origin', () => {
    runMain()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: SELECTION_FILL_MESSAGE_TYPE, settings },
        origin: 'https://evil.example',
        source: window,
      }),
    )

    expect(window[SELECTION_FILL_WINDOW_KEY]).toBeUndefined()
  })

  it('убирает настройки и слушатели при выгрузке страницы', () => {
    runMain()
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: SELECTION_FILL_MESSAGE_TYPE, settings },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )
    expect(window[SELECTION_FILL_WINDOW_KEY]).toEqual(settings)

    window.dispatchEvent(new Event('pagehide'))

    expect(window[SELECTION_FILL_WINDOW_KEY]).toBeUndefined()
  })

  it('убирает заливку по сообщению о выгрузке расширения', () => {
    runMain()
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: SELECTION_FILL_MESSAGE_TYPE, settings },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: SELECTION_FILL_DISPOSE_TYPE },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )

    expect(window[SELECTION_FILL_WINDOW_KEY]).toBeUndefined()
  })
})
