// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLIPBOARD_COPY_BUTTON_ID,
  CLIPBOARD_DUPLICATE_BUTTON_ID,
  CLIPBOARD_PASTE_BUTTON_ID,
  CLIPBOARD_SHIFT_BUTTON_ID,
} from '@/lib/geometry_clipboard/button'
import { GeometryClipboardController } from '@/lib/geometry_clipboard/controller'
import {
  SHIFT_DX_INPUT_ID,
  SHIFT_DY_INPUT_ID,
  SHIFT_PANEL_ID,
} from '@/lib/geometry_clipboard/panel'
import { GEOMETRY_CLIPBOARD_VERSION } from '@/lib/geometry_clipboard/types'
import { createTranslator } from '@/lib/i18n'
import { NATIVE_TOOLTIP_ID } from '@/lib/native_tooltip'
import { createFakeEditor, LINE_TWO } from './fake_editor'

const translator = createTranslator('ru')

const mountToolbar = (): HTMLElement => {
  const toolbar = document.createElement('div')
  toolbar.className = 'nk-on-map-toolbar'
  document.body.appendChild(toolbar)
  return toolbar
}

const getButton = (id: string): HTMLButtonElement | null =>
  document.getElementById(id) as HTMLButtonElement | null

const createController = () => {
  const fake = createFakeEditor()
  const onMessage = vi.fn()
  const controller = new GeometryClipboardController({
    getTranslator: () => translator,
    onMessage,
    observe: () => () => {},
  })
  return { controller, onMessage, ...fake }
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.spyOn(window, 'postMessage').mockImplementation(() => {})
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('geometry_clipboard/controller', () => {
  it('ставит кнопки в тулбар и включает их по состоянию редактора', () => {
    mountToolbar()
    const { controller, activity } = createController()
    controller.attachActivity(activity)

    for (const id of [
      CLIPBOARD_COPY_BUTTON_ID,
      CLIPBOARD_PASTE_BUTTON_ID,
      CLIPBOARD_DUPLICATE_BUTTON_ID,
      CLIPBOARD_SHIFT_BUTTON_ID,
    ]) {
      const button = getButton(id)
      expect(button).not.toBeNull()
      expect(button?.classList.contains('nk-on-map-toolbar__item')).toBe(true)
      expect(button?.getAttribute('aria-label')).toBeTruthy()
      expect(button?.getAttribute('title')).toBeNull()
    }

    expect(getButton(CLIPBOARD_COPY_BUTTON_ID)?.disabled).toBe(false)
    expect(getButton(CLIPBOARD_PASTE_BUTTON_ID)?.disabled).toBe(true)
    expect(getButton(CLIPBOARD_DUPLICATE_BUTTON_ID)?.disabled).toBe(false)
    expect(getButton(CLIPBOARD_SHIFT_BUTTON_ID)?.disabled).toBe(false)

    controller.stop()
    expect(getButton(CLIPBOARD_COPY_BUTTON_ID)).toBeNull()
  })

  it('показывает нативную подсказку при наведении на кнопку', () => {
    mountToolbar()
    const { controller, activity } = createController()
    controller.attachActivity(activity)

    const button = getButton(CLIPBOARD_COPY_BUTTON_ID)
    button?.dispatchEvent(new MouseEvent('mouseenter'))
    expect(document.getElementById(NATIVE_TOOLTIP_ID)?.textContent).toBe('Копировать геометрию')

    button?.dispatchEvent(new MouseEvent('mouseleave'))
    expect(document.getElementById(NATIVE_TOOLTIP_ID)).toBeNull()
  })

  it('копирует геометрию, вставляет буфер и дублирует контур', () => {
    mountToolbar()
    const { controller, onMessage, activity, drawnIds } = createController()
    controller.attachActivity(activity)

    expect(controller.copy()).toBe(true)
    expect(onMessage).toHaveBeenCalledWith('Геометрия скопирована в буфер')
    expect(controller.getClipboard()?.parts).toHaveLength(1)
    expect(getButton(CLIPBOARD_PASTE_BUTTON_ID)?.disabled).toBe(false)

    expect(controller.paste()).toBe('ok')
    expect(drawnIds()).toHaveLength(2)
    expect(onMessage).toHaveBeenCalledWith('Геометрия вставлена')

    expect(controller.duplicate()).toBe('ok')
    expect(drawnIds()).toHaveLength(4)
    expect(onMessage).toHaveBeenCalledWith('Геометрия продублирована')
  })

  it('показывает сообщение об ошибке хоста и откатывает операцию', () => {
    mountToolbar()
    const { controller, onMessage, activity, collection, drawnIds } = createController()
    collection.failOnAddCount = 1
    controller.attachActivity(activity)
    controller.setClipboard({
      version: GEOMETRY_CLIPBOARD_VERSION,
      copiedAt: 1,
      parts: [{ coordinates: LINE_TWO, name: null }],
    })

    expect(controller.paste()).toBe('failed')
    expect(drawnIds()).toEqual(['el-1'])
    expect(onMessage).toHaveBeenCalledWith('Ошибка редактора: изменения отменены')
  })

  it('открывает панель числового сдвига, проверяет ввод и применяет сдвиг', () => {
    mountToolbar()
    const { controller, onMessage, activity, drawnCoords } = createController()
    controller.attachActivity(activity)

    getButton(CLIPBOARD_SHIFT_BUTTON_ID)?.click()
    const panel = document.getElementById(SHIFT_PANEL_ID) as HTMLFormElement | null
    expect(panel).not.toBeNull()

    const dx = document.getElementById(SHIFT_DX_INPUT_ID) as HTMLInputElement
    const dy = document.getElementById(SHIFT_DY_INPUT_ID) as HTMLInputElement
    dx.value = '0'
    dy.value = '0'
    panel?.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(panel?.querySelector('.yamapper-clipboard-shift-error')?.textContent).toBe(
      'Укажите смещение по X или Y — число, отличное от нуля',
    )
    expect(document.getElementById(SHIFT_PANEL_ID)).not.toBeNull()

    dy.value = '1000'
    panel?.dispatchEvent(new Event('submit', { cancelable: true }))
    expect(document.getElementById(SHIFT_PANEL_ID)).toBeNull()
    expect(onMessage).toHaveBeenCalledWith('Геометрия сдвинута')
    const shifted = drawnCoords()['el-1'] as number[][]
    expect(shifted[0][1]).toBeGreaterThan(55.7)
  })
})
