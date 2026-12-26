// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import mapAreaMeasureMainScript from '@/entrypoints/map-area-measure-main.content'
import {
  AREA_MEASURE_BUTTON_ID,
  AREA_MEASURE_DISPOSE_MESSAGE_TYPE,
  AREA_MEASURE_ENABLED_MESSAGE_TYPE,
} from '@/lib/area_measure'
import { NMAPS_ORIGIN } from '@/lib/extension_origins'
import { createContentScriptContext } from '@/tests/setup/content_script_context'

const mountRuler = (): HTMLElement => {
  const container = document.createElement('div')
  const ruler = document.createElement('button')
  ruler.className = 'nk-button nk-button_theme_air nk-button_size_xl nk-map-ruler-control-view'
  container.appendChild(ruler)
  document.body.appendChild(container)
  return container
}

describe('map-area-measure-main.content', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    window.location.href = `${NMAPS_ORIGIN}/`
    Reflect.deleteProperty(globalThis, 'webpackChunknmaps')
  })

  afterEach(() => {
    window.dispatchEvent(new Event('pagehide'))
    document.body.innerHTML = ''
    Reflect.deleteProperty(globalThis, 'webpackChunknmaps')
  })

  it('ставит кнопку над линейкой и слушает настройку показа', () => {
    mountRuler()
    mapAreaMeasureMainScript.main?.(createContentScriptContext())
    expect(document.getElementById(AREA_MEASURE_BUTTON_ID)).not.toBeNull()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: AREA_MEASURE_ENABLED_MESSAGE_TYPE, enabled: false },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )
    expect(document.getElementById(AREA_MEASURE_BUTTON_ID)).toBeNull()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: AREA_MEASURE_ENABLED_MESSAGE_TYPE, enabled: true },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )
    expect(document.getElementById(AREA_MEASURE_BUTTON_ID)).not.toBeNull()
  })

  it('убирает кнопку при выгрузке и игнорирует чужой origin', () => {
    mountRuler()
    mapAreaMeasureMainScript.main?.(createContentScriptContext())

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: AREA_MEASURE_ENABLED_MESSAGE_TYPE, enabled: false },
        origin: 'https://evil.example',
        source: window,
      }),
    )
    expect(document.getElementById(AREA_MEASURE_BUTTON_ID)).not.toBeNull()

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: AREA_MEASURE_DISPOSE_MESSAGE_TYPE },
        origin: NMAPS_ORIGIN,
        source: window,
      }),
    )
    expect(document.getElementById(AREA_MEASURE_BUTTON_ID)).toBeNull()
  })
})
