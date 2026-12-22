// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoligonTab } from '@/components/PoligonTab'
import type { UploadStatus } from '@/hooks/useFileUpload'
import { LocaleProvider } from '@/hooks/useLocale'
import { OccupiedDatesProvider } from '@/hooks/useOccupiedDates'

const noop = () => {}

type RenderOptions = {
  isLoggedIn?: boolean
  isUploading?: boolean
  currentFileName?: string | null
  onUpload?: (input: { files: File[]; date: string }) => void
  onRequireAuth?: () => void
  onCancelUpload?: () => void
  onResetUpload?: () => void
  uploadStatus?: UploadStatus | null
}

const buildTab = ({
  isLoggedIn = false,
  isUploading = false,
  currentFileName = null,
  onUpload = noop,
  onRequireAuth = noop,
  onCancelUpload = noop,
  onResetUpload = noop,
  uploadStatus = null,
}: RenderOptions = {}) => (
  <LocaleProvider>
    <OccupiedDatesProvider isLoggedIn={isLoggedIn}>
      <PoligonTab
        isUploading={isUploading}
        progress={0}
        currentFileName={currentFileName}
        uploadStatus={uploadStatus}
        isLoggedIn={isLoggedIn}
        onRequireAuth={onRequireAuth}
        onUpload={onUpload}
        onCancelUpload={onCancelUpload}
        onResetUpload={onResetUpload}
      />
    </OccupiedDatesProvider>
  </LocaleProvider>
)

const renderTab = (options: RenderOptions = {}) => render(buildTab(options))

const selectFiles = (container: HTMLElement, files: File[]): void => {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')
  expect(input).not.toBeNull()
  fireEvent.change(input as HTMLInputElement, { target: { files } })
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('PoligonTab: дата полигона', () => {
  it('при открытии подставляет текущую дату', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 22, 12, 0, 0))

    const { container } = renderTab()

    const input = container.querySelector<HTMLInputElement>('#polygon_date')
    expect(input?.value).toBe('22-12-2026')
  })
})

describe('PoligonTab: выбор и загрузка файла', () => {
  it('после выбора файла не загружает его до нажатия кнопки «Загрузить»', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 22, 12, 0, 0))
    const onUpload = vi.fn()
    const file = new File(['geo'], 'polygons.geojson', { type: 'application/geo+json' })
    const { container } = renderTab({ isLoggedIn: true, onUpload })

    selectFiles(container, [file])

    expect(screen.getByText('polygons.geojson')).toBeDefined()
    expect(onUpload).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }))

    expect(onUpload).toHaveBeenCalledOnce()
    expect(onUpload).toHaveBeenCalledWith({ files: [file], date: '22-12-2026' })
  })

  it('позволяет выбрать несколько файлов и загружает их вместе', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 22, 12, 0, 0))
    const onUpload = vi.fn()
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })
    const { container } = renderTab({ isLoggedIn: true, onUpload })

    selectFiles(container, [first, second])

    expect(container.querySelector('input[type="file"]')?.hasAttribute('multiple')).toBe(true)
    expect(screen.getByText('first.geojson')).toBeDefined()
    expect(screen.getByText('second.gpx')).toBeDefined()
    expect(onUpload).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }))

    expect(onUpload).toHaveBeenCalledOnce()
    expect(onUpload).toHaveBeenCalledWith({ files: [first, second], date: '22-12-2026' })
  })

  it('позволяет удалить один из выбранных файлов перед загрузкой', () => {
    const onUpload = vi.fn()
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })
    const { container } = renderTab({ isLoggedIn: true, onUpload })

    selectFiles(container, [first, second])
    fireEvent.click(screen.getByRole('button', { name: 'Удалить файл second.gpx' }))

    expect(screen.getByText('first.geojson')).toBeDefined()
    expect(screen.queryByText('second.gpx')).toBeNull()
    expect(onUpload).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }))

    expect(onUpload).toHaveBeenCalledWith({ files: [first], date: expect.any(String) })
  })

  it('очищает выбранные файлы после успешной загрузки', () => {
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })
    const { container, rerender } = renderTab({ isLoggedIn: true })

    selectFiles(container, [first, second])
    expect(screen.getByText('first.geojson')).toBeDefined()
    expect(screen.getByText('second.gpx')).toBeDefined()

    rerender(
      buildTab({
        isLoggedIn: true,
        uploadStatus: { level: 'success', message: 'Загрузка завершена' },
      }),
    )

    expect(screen.queryByText('first.geojson')).toBeNull()
    expect(screen.queryByText('second.gpx')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Загрузить' })).toBeNull()
    expect(screen.getByText('Перетащите файлы сюда')).toBeDefined()
  })

  it('проверяет формат и пустые файлы сразу при выборе', () => {
    const badFormat = new File(['x'], 'notes.txt', { type: 'text/plain' })
    const empty = new File([], 'empty.geojson', { type: 'application/geo+json' })
    const valid = new File(['{}'], 'ok.geojson', { type: 'application/geo+json' })
    const { container } = renderTab({ isLoggedIn: true })

    selectFiles(container, [badFormat, empty, valid])

    expect(screen.getByText('Неподдерживаемый формат')).toBeDefined()
    expect(screen.getByText('Пустой файл')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Загрузить' }).hasAttribute('disabled')).toBe(true)
  })

  it('добавляет файлы к уже выбранным и не дублирует одинаковые', () => {
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })
    const { container } = renderTab({ isLoggedIn: true })

    selectFiles(container, [first])
    selectFiles(container, [first, second])

    expect(screen.getAllByText('first.geojson')).toHaveLength(1)
    expect(screen.getByText('second.gpx')).toBeDefined()
    expect(screen.getByText('Файл уже добавлен: first.geojson')).toBeDefined()
  })

  it('очищает весь список кнопкой «Очистить»', () => {
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })
    const onResetUpload = vi.fn()
    const { container } = renderTab({ isLoggedIn: true, onResetUpload })

    selectFiles(container, [first, second])
    onResetUpload.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }))

    expect(screen.queryByText('first.geojson')).toBeNull()
    expect(screen.queryByText('second.gpx')).toBeNull()
    expect(screen.getByText('Перетащите файлы сюда')).toBeDefined()
    expect(onResetUpload).toHaveBeenCalledOnce()
  })

  it('очищает результаты загрузки после успешной загрузки', () => {
    const onResetUpload = vi.fn()
    const { rerender } = renderTab({
      isLoggedIn: true,
      onResetUpload,
      uploadStatus: { level: 'success', message: 'Загрузка завершена' },
    })

    expect(screen.getByText('Загрузка завершена')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Очистить' }))
    expect(onResetUpload).toHaveBeenCalledOnce()

    rerender(buildTab({ isLoggedIn: true, uploadStatus: null }))
    expect(screen.queryByText('Загрузка завершена')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Очистить' })).toBeNull()
  })

  it('не даёт загрузить форму с невалидной датой', () => {
    const file = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const { container } = renderTab({ isLoggedIn: true })

    selectFiles(container, [file])
    fireEvent.change(container.querySelector('#polygon_date') as HTMLInputElement, {
      target: { value: '' },
    })

    expect(screen.getByText('Неверный формат даты')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Загрузить' }).hasAttribute('disabled')).toBe(true)
  })

  it('показывает отмену во время загрузки и текущий файл', () => {
    const onCancelUpload = vi.fn()
    renderTab({
      isLoggedIn: true,
      isUploading: true,
      currentFileName: 'first.geojson',
      onCancelUpload,
    })

    expect(screen.getByText('Обработка: first.geojson')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))
    expect(onCancelUpload).toHaveBeenCalledOnce()
  })

  it('показывает «Повторить» после ошибки и оставляет файлы', () => {
    const file = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const { container, rerender } = renderTab({ isLoggedIn: true })

    selectFiles(container, [file])
    rerender(
      buildTab({
        isLoggedIn: true,
        uploadStatus: {
          level: 'error',
          message: 'Ошибка загрузки',
          fileResults: [{ name: 'first.geojson', ok: false, message: 'Ошибка загрузки' }],
        },
      }),
    )

    expect(container.querySelectorAll('.upload-selected-file')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeDefined()
  })

  it('при частичном успехе оставляет только файлы с ошибками', () => {
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })
    const { container, rerender } = renderTab({ isLoggedIn: true })

    selectFiles(container, [first, second])
    rerender(
      buildTab({
        isLoggedIn: true,
        uploadStatus: {
          level: 'success',
          message: 'Файлов загружено: 1, с ошибками: 1',
          fileResults: [
            { name: 'first.geojson', ok: true },
            { name: 'second.gpx', ok: false, message: 'Ошибка' },
          ],
        },
      }),
    )

    const selectedNames = Array.from(container.querySelectorAll('.upload-selected-file')).map(
      (node) => node.textContent,
    )
    expect(selectedNames).toEqual(['second.gpx'])
    expect(screen.getByText('Файлов загружено: 1, с ошибками: 1')).toBeDefined()
  })

  it('очищает результаты при добавлении новых файлов после загрузки', () => {
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })
    const onResetUpload = vi.fn()
    const { container } = renderTab({
      isLoggedIn: true,
      onResetUpload,
      uploadStatus: {
        level: 'success',
        message: 'Загрузка завершена',
        fileResults: [{ name: 'first.geojson', ok: true }],
      },
    })

    expect(screen.getByText('Загрузка завершена')).toBeDefined()
    selectFiles(container, [second])

    expect(onResetUpload).toHaveBeenCalledOnce()
    expect(screen.getByText('second.gpx')).toBeDefined()
  })
})
