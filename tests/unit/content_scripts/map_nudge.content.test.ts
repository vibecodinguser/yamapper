// @vitest-environment happy-dom

/**
 * Content script сдвига.
 *
 * Проверяем то, что видно снаружи: скрипт стартует, помечает состояние для
 * диагностики и убирает за собой при выгрузке страницы.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import mapNudgeScript from '@/entrypoints/map-nudge.content'
import { EDITOR_TOAST_ID } from '@/lib/editor_toast'
import { NUDGE_STATE_ATTR } from '@/lib/nudge'
import { createContentScriptContext } from '@/tests/setup/content_script_context'

const getState = (): string | null => document.documentElement.getAttribute(NUDGE_STATE_ATTR)

const firePagehide = (): void => {
  window.dispatchEvent(new Event('pagehide'))
}

let ctx: ReturnType<typeof createContentScriptContext>

beforeEach(() => {
  ctx = createContentScriptContext()
  document.body.innerHTML = ''
  document.documentElement.removeAttribute(NUDGE_STATE_ATTR)
  Reflect.deleteProperty(globalThis, 'webpackChunknmaps')
})

afterEach(() => {
  firePagehide()
  document.body.innerHTML = ''
  document.documentElement.removeAttribute(NUDGE_STATE_ATTR)
  Reflect.deleteProperty(globalThis, 'webpackChunknmaps')
  vi.restoreAllMocks()
})

describe('map-nudge.content', () => {
  it('стартует и помечает состояние для диагностики', () => {
    mapNudgeScript.main?.(ctx)

    // Модулей НЯК в тесте нет, поэтому хук стоит без перехваченных классов.
    expect(getState()).toBe('hooked:0')
  })

  it('не падает без ymaps и webpack-рантайма', () => {
    expect(() => mapNudgeScript.main?.(ctx)).not.toThrow()
  })

  it('при выгрузке страницы снимает метку и убирает плашку', () => {
    mapNudgeScript.main?.(ctx)
    expect(getState()).not.toBeNull()

    firePagehide()

    expect(getState()).toBeNull()
    expect(document.getElementById(EDITOR_TOAST_ID)).toBeNull()
  })
})
