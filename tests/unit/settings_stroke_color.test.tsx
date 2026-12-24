// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { StrokeColorSection } from '@/components/StrokeColorSection'
import { LocaleProvider } from '@/hooks/useLocale'
import { useStrokeColor } from '@/hooks/useStrokeColor'
import {
  DEFAULT_STROKE_COLOR,
  STROKE_COLOR_ENABLED_STORAGE_KEY,
  STROKE_COLOR_STORAGE_KEY,
} from '@/lib/stroke_color'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'

const Harness = () => {
  const strokeColor = useStrokeColor()
  return <StrokeColorSection {...strokeColor} />
}

const renderSection = () =>
  render(<Harness />, {
    wrapper: LocaleProvider,
  })

const storedRaw = async () =>
  (await browser.storage.local.get(STROKE_COLOR_STORAGE_KEY))[STROKE_COLOR_STORAGE_KEY]

const storedEnabled = async () =>
  (await browser.storage.local.get(STROKE_COLOR_ENABLED_STORAGE_KEY))[
    STROKE_COLOR_ENABLED_STORAGE_KEY
  ]

describe('секция «Граница объектов блокнота»', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ ok: true } as never)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('показывает название, тумблер и применяет цвет сразу, без кнопки', async () => {
    renderSection()
    await screen.findByRole('textbox')
    const input = screen.getByRole('textbox')
    const toggle = screen.getByRole('switch', { name: 'Включить границу объектов блокнота' })

    expect(screen.getByRole('heading', { name: 'Граница объектов блокнота' })).toBeTruthy()
    expect(toggle).toHaveProperty('checked', true)
    expect(screen.queryByRole('button', { name: 'Применить' })).toBeNull()

    fireEvent.change(input, { target: { value: '123456' } })

    await waitFor(async () => {
      expect(await storedRaw()).toBe('123456')
    })
    expect(input).toHaveProperty('value', '123456')
  })

  it('выключает функцию, блокирует поле и возвращает объектам дефолтный цвет', async () => {
    renderSection()
    await screen.findByRole('textbox')
    const input = screen.getByRole('textbox')
    const toggle = screen.getByRole('switch', { name: 'Включить границу объектов блокнота' })

    fireEvent.change(input, { target: { value: '123456' } })
    await waitFor(async () => {
      expect(await storedRaw()).toBe('123456')
    })

    fireEvent.click(toggle)

    await waitFor(async () => {
      expect(await storedEnabled()).toBe(false)
    })
    expect(input).toHaveProperty('disabled', true)
    expect(input).toHaveProperty('value', '123456')
    expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
      action: 'applyStrokeColor',
      color: DEFAULT_STROKE_COLOR,
    })

    fireEvent.click(toggle)

    await waitFor(async () => {
      expect(await storedEnabled()).toBe(true)
    })
    expect(input).toHaveProperty('disabled', false)
    await waitFor(() => {
      expect(browser.runtime.sendMessage).toHaveBeenCalledWith({
        action: 'applyStrokeColor',
        color: '#123456',
      })
    })
  })

  it('не сохраняет некорректный hex и сбрасывает пустое поле', async () => {
    renderSection()
    await screen.findByRole('textbox')
    const input = screen.getByRole('textbox')

    fireEvent.change(input, { target: { value: '123456' } })
    await waitFor(async () => {
      expect(await storedRaw()).toBe('123456')
    })

    fireEvent.change(input, { target: { value: 'zz' } })

    expect(screen.getByRole('alert').textContent).toBe('Введите цвет в формате RGB или RRGGBB')
    expect(await storedRaw()).toBe('123456')

    fireEvent.change(input, { target: { value: '' } })

    await waitFor(async () => {
      expect(await storedRaw()).toBe('')
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('применяет цвет из color picker', async () => {
    renderSection()
    const picker = await screen.findByLabelText('Выбрать цвет границы объектов блокнота')

    fireEvent.change(picker, { target: { value: '#abcdef' } })

    expect(screen.getByRole('textbox')).toHaveProperty('value', 'abcdef')
    await waitFor(async () => {
      expect(await storedRaw()).toBe('abcdef')
    })
  })
})
