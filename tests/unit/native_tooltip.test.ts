// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  attachNativeTooltip,
  hideNativeTooltip,
  NATIVE_TOOLTIP_ID,
  setNativeTooltipText,
} from '@/lib/native_tooltip'

const mountButton = (): HTMLButtonElement => {
  const button = document.createElement('button')
  document.body.appendChild(button)
  return button
}

const getTooltip = (): HTMLElement | null => document.getElementById(NATIVE_TOOLTIP_ID)

beforeEach(() => {
  document.body.innerHTML = ''
})

afterEach(() => {
  hideNativeTooltip()
  document.body.innerHTML = ''
})

describe('native_tooltip', () => {
  it('показывает подсказку по наведению в разметке нативной плашки', () => {
    const button = mountButton()
    attachNativeTooltip(button, 'Копировать геометрию')

    button.dispatchEvent(new MouseEvent('mouseenter'))
    const tooltip = getTooltip()
    expect(tooltip).not.toBeNull()
    expect(tooltip?.classList.contains('nk-popup_view_tooltip')).toBe(true)
    expect(tooltip?.classList.contains('nk-popup_theme_islands')).toBe(true)
    expect(tooltip?.classList.contains('nk-popup_visible')).toBe(true)
    expect(tooltip?.querySelector('.nk-popup__content')?.textContent).toBe('Копировать геометрию')
  })

  it('прячет подсказку по уходу мыши и нажатию', () => {
    const button = mountButton()
    attachNativeTooltip(button, 'Сдвинуть')
    button.dispatchEvent(new MouseEvent('mouseenter'))
    expect(getTooltip()).not.toBeNull()

    button.dispatchEvent(new MouseEvent('mouseleave'))
    expect(getTooltip()).toBeNull()

    button.dispatchEvent(new MouseEvent('mouseenter'))
    button.dispatchEvent(new MouseEvent('mousedown'))
    expect(getTooltip()).toBeNull()
  })

  it('обновляет текст и держит одну подсказку на странице', () => {
    const first = mountButton()
    const second = mountButton()
    attachNativeTooltip(first, 'Первая')
    attachNativeTooltip(second, 'Вторая')

    first.dispatchEvent(new MouseEvent('mouseenter'))
    expect(getTooltip()?.textContent).toBe('Первая')

    setNativeTooltipText(first, 'Новая')
    first.dispatchEvent(new MouseEvent('mouseleave'))
    first.dispatchEvent(new MouseEvent('mouseenter'))
    expect(getTooltip()?.textContent).toBe('Новая')

    second.dispatchEvent(new MouseEvent('mouseenter'))
    expect(document.querySelectorAll('.nk-popup_view_tooltip')).toHaveLength(1)
    expect(getTooltip()?.textContent).toBe('Вторая')
  })

  it('показывает подсказку и у неактивной кнопки', () => {
    const button = mountButton()
    button.disabled = true
    attachNativeTooltip(button, 'Вставить геометрию')

    button.dispatchEvent(new MouseEvent('mouseenter'))
    expect(getTooltip()?.textContent).toBe('Вставить геометрию')
  })

  it('не дублирует слушатели при повторной привязке', () => {
    const button = mountButton()
    attachNativeTooltip(button, 'Раз')
    attachNativeTooltip(button, 'Два')

    button.dispatchEvent(new MouseEvent('mouseenter'))
    expect(document.querySelectorAll('.nk-popup_view_tooltip')).toHaveLength(1)
    expect(getTooltip()?.textContent).toBe('Два')
  })
})
