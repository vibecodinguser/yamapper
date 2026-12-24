// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { SelectionFillSection } from '@/components/SelectionFillSection'
import { LocaleProvider } from '@/hooks/useLocale'
import { useSelectionFill } from '@/hooks/useSelectionFill'
import { SELECTION_FILL_STORAGE_KEY } from '@/lib/selection_fill'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'

const Harness = () => {
  const selectionFill = useSelectionFill()
  return <SelectionFillSection {...selectionFill} />
}

const renderSection = () =>
  render(<Harness />, {
    wrapper: LocaleProvider,
  })

const waitForSwitch = () =>
  screen.findByRole('switch', { name: 'Включить заливку выделенного объекта' })

const storedSettings = async () =>
  (await browser.storage.local.get(SELECTION_FILL_STORAGE_KEY))[SELECTION_FILL_STORAGE_KEY]

describe('секция «Заливка выделенного объекта»', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('загружает выключенную заливку и цвет по умолчанию', async () => {
    renderSection()
    const toggle = await waitForSwitch()

    expect(toggle).toHaveProperty('checked', false)
    expect(screen.getByLabelText('Цвет заливки')).toHaveProperty('value', '2e9d4f')
    expect(screen.getByLabelText('Цвет заливки')).toHaveProperty('disabled', true)
    expect(screen.getByLabelText('Выбрать цвет заливки')).toHaveProperty('value', '#2e9d4f')
    expect(screen.getByLabelText('Выбрать цвет заливки')).toHaveProperty('disabled', true)
  })

  it('включает и выключает заливку, блокируя поле и сохраняя значение', async () => {
    renderSection()
    const toggle = await waitForSwitch()

    fireEvent.click(toggle)

    await waitFor(async () => {
      expect(await storedSettings()).toMatchObject({ enabled: true })
    })
    expect(screen.getByLabelText('Цвет заливки')).toHaveProperty('disabled', false)
    expect(screen.getByLabelText('Выбрать цвет заливки')).toHaveProperty('disabled', false)

    const input = screen.getByLabelText('Цвет заливки')
    fireEvent.change(input, { target: { value: '123456' } })
    await waitFor(async () => {
      expect(await storedSettings()).toMatchObject({ enabled: true, color: '#123456' })
    })

    fireEvent.click(toggle)

    await waitFor(async () => {
      expect(await storedSettings()).toMatchObject({ enabled: false, color: '#123456' })
    })
    expect(screen.getByLabelText('Цвет заливки')).toHaveProperty('disabled', true)
    expect(screen.getByLabelText('Выбрать цвет заливки')).toHaveProperty('disabled', true)
    expect(screen.getByLabelText('Цвет заливки')).toHaveProperty('value', '123456')
  })

  it('сохраняет корректный hex сразу, а некорректный не применяет', async () => {
    renderSection()
    const toggle = await waitForSwitch()
    fireEvent.click(toggle)
    const input = screen.getByLabelText('Цвет заливки')

    fireEvent.change(input, { target: { value: '123456' } })
    await waitFor(async () => {
      expect(await storedSettings()).toMatchObject({ color: '#123456' })
    })

    fireEvent.change(input, { target: { value: 'zz' } })

    expect(screen.getByRole('alert').textContent).toBe('Введите цвет в формате RGB или RRGGBB')
    expect(await storedSettings()).toMatchObject({ color: '#123456' })

    fireEvent.change(input, { target: { value: '' } })

    expect(screen.queryByRole('alert')).toBeNull()
    await waitFor(async () => {
      expect(await storedSettings()).toMatchObject({ color: '#2e9d4f' })
    })
  })

  it('применяет цвет из color picker', async () => {
    renderSection()
    const toggle = await waitForSwitch()
    fireEvent.click(toggle)
    const picker = screen.getByLabelText('Выбрать цвет заливки')

    fireEvent.change(picker, { target: { value: '#abcdef' } })

    expect(screen.getByLabelText('Цвет заливки')).toHaveProperty('value', 'abcdef')
    await waitFor(async () => {
      expect(await storedSettings()).toMatchObject({ color: '#abcdef' })
    })
  })

  it('подхватывает изменения из другого контекста', async () => {
    renderSection()
    const toggle = await waitForSwitch()

    await browser.storage.local.set({
      [SELECTION_FILL_STORAGE_KEY]: {
        enabled: false,
        color: '#010203',
      },
    })

    await waitFor(() => {
      expect(toggle).toHaveProperty('checked', false)
      expect(screen.getByLabelText('Цвет заливки')).toHaveProperty('value', '010203')
    })
  })
})
