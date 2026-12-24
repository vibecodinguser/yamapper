// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import mapStrokeRecolorMainScript from '@/entrypoints/map-stroke-recolor-main.content'
import { NMAPS_ORIGIN } from '@/lib/extension_origins'
import { NMAPS_MAP_RESIZE_EVENT } from '@/lib/nmaps_map_resize_notify'
import {
  parseStrokeColorMessage,
  STROKE_COLOR_MESSAGE_TYPE,
  STROKE_COLOR_WINDOW_KEY,
} from '@/lib/stroke_color'
import { createContentScriptContext } from '@/tests/setup/content_script_context'

const runMain = (): void => {
  mapStrokeRecolorMainScript.main?.(createContentScriptContext())
}

describe('map-stroke-recolor-main.content', () => {
  beforeEach(() => {
    window.location.href = `${NMAPS_ORIGIN}/`
  })

  afterEach(() => {
    delete window[STROKE_COLOR_WINDOW_KEY]
  })

  it('применяет цвет контура из postMessage и просит перерисовать карту', () => {
    const repaint = vi.fn()
    document.addEventListener(NMAPS_MAP_RESIZE_EVENT, repaint)
    runMain()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: STROKE_COLOR_MESSAGE_TYPE, color: '#aabbcc' },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )

    expect(window[STROKE_COLOR_WINDOW_KEY]).toBe('#aabbcc')
    expect(repaint).toHaveBeenCalledTimes(1)
    expect(parseStrokeColorMessage({ type: STROKE_COLOR_MESSAGE_TYPE, color: '#aabbcc' })).toBe(
      '#aabbcc',
    )
    document.removeEventListener(NMAPS_MAP_RESIZE_EVENT, repaint)
  })

  it('игнорирует postMessage с чужим origin', () => {
    runMain()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: STROKE_COLOR_MESSAGE_TYPE, color: '#aabbcc' },
        origin: 'https://evil.example',
        source: window,
      }),
    )

    expect(window[STROKE_COLOR_WINDOW_KEY]).toBeUndefined()
  })
})
