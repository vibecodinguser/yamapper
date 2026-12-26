// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { NotebookExportApp } from '@/entrypoints/notebook-export/App'

const mocks = vi.hoisted(() => ({
  handleLogin: vi.fn(async () => {}),
  isLoggedIn: true,
  isLoggingIn: false,
  pointDateProps: null as Record<string, unknown> | null,
}))

vi.mock('@/components/PointDateField', () => ({
  PointDateField: (props: Record<string, unknown>) => {
    mocks.pointDateProps = props
    return (
      <input
        aria-label="Дата блокнота"
        value={String(props.value ?? '')}
        onChange={(event) => {
          ;(props.onChange as (value: string) => void)(event.target.value)
        }}
      />
    )
  },
}))

vi.mock('@/hooks/useOccupiedDates', () => ({
  OccupiedDatesProvider: ({ children }: { children: ReactNode }) => children,
}))

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    isLoggedIn: mocks.isLoggedIn,
    isLoggingIn: mocks.isLoggingIn,
    handleLogin: mocks.handleLogin,
  }),
}))

vi.mock('@/hooks/useLocale', async () => {
  const { createTranslator } = await import('@/lib/i18n')
  const t = createTranslator('ru')
  return {
    useLocale: () => ({ locale: 'ru', t }),
  }
})

const index = {
  paths: {
    line: [
      [37.5, 55.6],
      [37.7, 55.7],
    ],
  },
  points: {
    line: { coords: [37.5, 55.6], desc: 'Дорога' },
    point: { coords: [37.4, 55.5], desc: 'Точка' },
  },
}

const setLocation = (search: string): void => {
  window.history.replaceState({}, '', `/${search}`)
}

beforeEach(() => {
  mocks.isLoggedIn = true
  mocks.isLoggingIn = false
  mocks.handleLogin.mockClear()
  mocks.pointDateProps = null
  setLocation('?notebookDate=2026-12-26')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.history.replaceState({}, '', '/')
})

describe('NotebookExportApp', () => {
  it('читает запись за активную дату и выгружает её в выбранном формате', async () => {
    const sendMessage = vi
      .spyOn(browser.runtime, 'sendMessage')
      .mockResolvedValue({ ok: true, data: index } as never)
    const createObjectURL = vi.fn(() => 'blob:test')
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL: vi.fn() })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('notebook-2026-12-26.geojson')
    })

    render(<NotebookExportApp />)

    expect(await screen.findByText('Объектов: 2')).toBeDefined()
    expect(sendMessage).toHaveBeenCalledWith({
      action: 'downloadNotebookIndex',
      targetDate: '2026-12-26',
      locale: 'ru',
    })
    expect(mocks.pointDateProps?.syncTrackerDate).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'GeoJSON' }))

    expect(click).toHaveBeenCalledOnce()
    expect(await screen.findByText('Файл сохранён')).toBeDefined()
    expect(screen.getByRole('button', { name: 'KML' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'GPX' })).toBeDefined()
  })

  it('фильтрует запись по выбранному объекту и копирует его координаты', async () => {
    setLocation('?notebookDate=2026-12-26&objectId=line&title=%D0%94%D0%BE%D1%80%D0%BE%D0%B3%D0%B0')
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ ok: true, data: index } as never)
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(<NotebookExportApp />)

    expect(await screen.findByText('Объект: Дорога')).toBeDefined()
    expect(screen.getByText('Объектов: 1')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Копировать координаты' }))

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('37.5, 55.6\n37.7, 55.7'))
    expect(await screen.findByText('Координаты скопированы')).toBeDefined()
  })

  it('просит войти, если пользователь не авторизован', async () => {
    mocks.isLoggedIn = false
    const sendMessage = vi.spyOn(browser.runtime, 'sendMessage')

    render(<NotebookExportApp />)

    expect(screen.getByText('Войдите в Яндекс, чтобы читать Блокнот')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }))
    expect(mocks.handleLogin).toHaveBeenCalledOnce()
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it('показывает ошибку, если запись на дату не найдена', async () => {
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({
      ok: false,
      code: 'NOT_FOUND',
    } as never)

    render(<NotebookExportApp />)

    expect(await screen.findByText('Запись за эту дату не найдена')).toBeDefined()
  })
})
