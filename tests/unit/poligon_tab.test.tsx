// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoligonTab } from '@/components/PoligonTab'
import type { UploadStatus } from '@/hooks/useFileUpload'
import { LocaleProvider } from '@/hooks/useLocale'
import { OccupiedDatesProvider } from '@/hooks/useOccupiedDates'
import { formatFileSize } from '@/lib/file_size'
import type { UploadBatchSummary } from '@/lib/upload_history'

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
  lastBatch?: UploadBatchSummary | null
  isUndoing?: boolean
  onUndoLastUpload?: () => void
  onReloadMap?: () => void
  onGrantDiskAccess?: () => void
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
  lastBatch = null,
  isUndoing = false,
  onUndoLastUpload = noop,
  onReloadMap,
  onGrantDiskAccess,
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
        lastBatch={lastBatch}
        isUndoing={isUndoing}
        onUndoLastUpload={onUndoLastUpload}
        onReloadMap={onReloadMap}
        onGrantDiskAccess={onGrantDiskAccess}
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

  it('держит слот подсказки под датой, даже когда подсказки нет', () => {
    const { container } = renderTab()

    const hint = container.querySelector('.upload-date-hint')
    expect(hint).not.toBeNull()
    expect(hint?.textContent).toBe('')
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
    expect(screen.queryByText('Перетащите файлы сюда')).toBeNull()
    expect(container.querySelector('.upload-dropzone-pick')).toBeNull()
    expect(container.querySelector('.upload-dropzone-choose')).toBeNull()
    const addButton = container.querySelector('.upload-actions .upload-files-add-btn')
    expect(addButton).not.toBeNull()
    expect(addButton?.classList.contains('submit-btn--inline')).toBe(true)
    expect(screen.getByRole('button', { name: 'Добавить файлы' })).toBeDefined()
    expect(screen.queryByText(/^Файлы \(/)).toBeNull()
    expect(container.querySelector('.upload-actions .upload-submit-btn')).not.toBeNull()
    expect(container.querySelector('.upload-actions .upload-clear-btn')).not.toBeNull()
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

  it('очищает выбранные файлы после успешной загрузки и переводит в экран результата', () => {
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })
    const onResetUpload = vi.fn()
    const { container, rerender } = renderTab({ isLoggedIn: true, onResetUpload })

    selectFiles(container, [first, second])
    expect(screen.getByText('first.geojson')).toBeDefined()
    expect(screen.getByText('second.gpx')).toBeDefined()

    rerender(
      buildTab({
        isLoggedIn: true,
        onResetUpload,
        uploadStatus: { level: 'success', message: 'Загрузка завершена' },
      }),
    )

    expect(screen.queryByText('first.geojson')).toBeNull()
    expect(screen.queryByText('second.gpx')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Загрузить' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Очистить' })).toBeNull()
    expect(screen.queryByText('Перетащите файлы сюда')).toBeNull()
    expect(container.querySelector('.upload-progress-ring')).toBeNull()
    expect(screen.getByRole('button', { name: 'Загрузить ещё' })).toBeDefined()

    onResetUpload.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить ещё' }))
    expect(onResetUpload).toHaveBeenCalledOnce()

    rerender(buildTab({ isLoggedIn: true, onResetUpload, uploadStatus: null }))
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
    expect(container.querySelectorAll('.upload-file-preview--error')).toHaveLength(2)
    expect(container.querySelectorAll('.upload-file-preview-error-icon')).toHaveLength(2)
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

  it('не показывает кнопку «Очистить» после успешной загрузки без файлов', () => {
    const onResetUpload = vi.fn()
    const { container } = renderTab({
      isLoggedIn: true,
      onResetUpload,
      uploadStatus: { level: 'success', message: 'Загрузка завершена' },
    })

    expect(screen.getByText('Загрузка завершена')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Очистить' })).toBeNull()
    expect(container.querySelector('.upload-actions')).toBeNull()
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

  it('показывает последнюю загрузку и отменяет её по кнопке', () => {
    const onUndoLastUpload = vi.fn()
    const lastBatch: UploadBatchSummary = {
      batchId: 'batch-1',
      date: '2026-12-26',
      files: ['area.geojson', 'line.geojson'],
      objectCount: 3,
      createdAt: 100,
    }
    const { container, rerender } = renderTab({
      isLoggedIn: true,
      onUndoLastUpload,
      uploadStatus: { level: 'success', message: 'Загрузка завершена' },
      lastBatch,
    })

    expect(
      screen.getByText('Последняя загрузка: 26-12-2026 · файлов: 2 · объектов: 3'),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Отменить последнюю загрузку' }))
    expect(onUndoLastUpload).toHaveBeenCalledOnce()

    rerender(buildTab({ isLoggedIn: true, lastBatch, isUndoing: true }))
    expect(screen.getByRole('button', { name: 'Откат…' }).hasAttribute('disabled')).toBe(true)
    expect(container.querySelector('.upload-undo-btn')).not.toBeNull()
  })

  it('скрывает форму системы координат для файла с ошибкой загрузки', () => {
    const file = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const { container, rerender } = renderTab({ isLoggedIn: true })

    selectFiles(container, [file])
    expect(screen.getByRole('combobox', { name: 'Система координат' })).toBeDefined()

    rerender(
      buildTab({
        isLoggedIn: true,
        uploadStatus: {
          level: 'error',
          message: 'Общая ошибка',
          fileResults: [{ name: 'first.geojson', ok: false, message: 'Ошибка файла' }],
        },
      }),
    )

    expect(screen.queryByRole('combobox', { name: 'Система координат' })).toBeNull()
    expect(screen.getByText('Ошибка файла')).toBeDefined()
  })

  it('скрывает форму системы координат, если не удалось разобрать файл', async () => {
    const file = new File(['{broken'], 'broken.geojson', { type: 'application/geo+json' })
    const { container } = renderTab({ isLoggedIn: true })

    selectFiles(container, [file])

    expect(await screen.findByText(/Не удалось разобрать файл/)).toBeDefined()
    expect(screen.queryByRole('combobox', { name: 'Система координат' })).toBeNull()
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

describe('PoligonTab: итоговый отчёт', () => {
  const batch: UploadBatchSummary = {
    batchId: 'batch-7',
    date: '2026-12-27',
    files: ['area.geojson', 'line.geojson'],
    objectCount: 1240,
    createdAt: 100,
  }

  it('после успешной загрузки показывает дату, файлы, объекты и откат этой партии', () => {
    const onUndoLastUpload = vi.fn()
    const { container } = renderTab({
      isLoggedIn: true,
      onUndoLastUpload,
      lastBatch: batch,
      uploadStatus: {
        level: 'success',
        message: 'Завершено: загружено файлов: 2',
        fileResults: [
          { name: 'area.geojson', ok: true },
          { name: 'line.geojson', ok: true },
        ],
        batch,
      },
    })

    const report = container.querySelector('.upload-report--success')
    expect(report).not.toBeNull()
    expect(screen.getByText('Загрузка завершена')).toBeDefined()
    expect(screen.queryByText('Завершено: загружено файлов: 2')).toBeNull()
    const stats = Array.from(container.querySelectorAll('.upload-report-stat')).map((node) => [
      node.querySelector('dt')?.textContent,
      node.querySelector('dd')?.textContent?.replace(/\s/g, ' '),
    ])
    expect(stats).toEqual([
      ['Дата блокнота', '27-12-2026'],
      ['Файлов', '2'],
      ['Объектов', '1 240'],
    ])
    expect(screen.getByRole('list', { name: 'Результаты по файлам' }).children).toHaveLength(2)
    expect(container.querySelector('.upload-undo-info')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Отменить эту загрузку' }))
    expect(onUndoLastUpload).toHaveBeenCalledOnce()
  })

  it('при частичной загрузке поднимает сводку над списком файлов и подсказывает, что делать с ошибками', () => {
    const second = new File(['two'], 'broken.gpx', { type: 'application/gpx+xml' })
    const partialBatch = { ...batch, files: ['area.geojson'] }
    const onResetUpload = vi.fn()
    const { container, rerender } = renderTab({ isLoggedIn: true, onResetUpload })

    selectFiles(container, [second])
    rerender(
      buildTab({
        isLoggedIn: true,
        onResetUpload,
        lastBatch: partialBatch,
        uploadStatus: {
          level: 'success',
          message: 'Файлов загружено: 1, с ошибками: 1',
          fileResults: [
            { name: 'area.geojson', ok: true },
            { name: 'broken.gpx', ok: false, message: 'Ошибка' },
          ],
          batch: partialBatch,
        },
      }),
    )

    const report = container.querySelector('.upload-report--partial')
    const dropzone = container.querySelector('.upload-dropzone')
    expect(report).not.toBeNull()
    expect(dropzone).not.toBeNull()
    expect(
      (report as HTMLElement).compareDocumentPosition(dropzone as HTMLElement) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.getByText('Загружено частично')).toBeDefined()
    expect(screen.getByText('1 из 2')).toBeDefined()
    expect(screen.getByText(/Файлы с ошибками остались в списке ниже/)).toBeDefined()

    onResetUpload.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть сводку' }))
    expect(onResetUpload).toHaveBeenCalledOnce()
  })

  it('не показывает кольцо прогресса вне активной загрузки — ни после итога, ни при lastBatch', () => {
    const { container, rerender } = renderTab({ isLoggedIn: true, lastBatch: batch })
    expect(container.querySelector('.upload-progress-ring')).toBeNull()

    rerender(buildTab({ isLoggedIn: true, isUploading: true, currentFileName: 'area.geojson' }))
    expect(container.querySelector('.upload-progress-ring')).not.toBeNull()

    rerender(
      buildTab({
        isLoggedIn: true,
        isUploading: false,
        uploadStatus: { level: 'error', message: 'Сбой сети' },
      }),
    )
    expect(container.querySelector('.upload-progress-ring')).toBeNull()
  })

  it('при одном успешном файле не дублирует список результатов и показывает имя файла компактно', () => {
    const singleBatch = { ...batch, files: ['only.geojson'] }
    const { container } = renderTab({
      isLoggedIn: true,
      lastBatch: singleBatch,
      uploadStatus: {
        level: 'success',
        message: 'Завершено: файл загружен',
        fileResults: [{ name: 'only.geojson', ok: true }],
        batch: singleBatch,
      },
    })

    expect(container.querySelector('.upload-report-single-file')?.textContent).toBe('only.geojson')
    expect(screen.queryByRole('list', { name: 'Результаты по файлам' })).toBeNull()
  })

  it('сворачивает длинный список из 4+ успешных файлов в раскрывашку', () => {
    const manyNames = ['a.geojson', 'b.geojson', 'c.geojson', 'd.geojson']
    const manyBatch = { ...batch, files: manyNames }
    const { container } = renderTab({
      isLoggedIn: true,
      lastBatch: manyBatch,
      uploadStatus: {
        level: 'success',
        message: 'Завершено: загружено файлов: 4',
        fileResults: manyNames.map((name) => ({ name, ok: true })),
        batch: manyBatch,
      },
    })

    const details = container.querySelector('details.upload-file-results-details')
    expect(details).not.toBeNull()
    expect(details?.hasAttribute('open')).toBe(false)
    expect(screen.getByText('Показать загруженные файлы (4)')).toBeDefined()
  })

  it('показывает пометки о добавлении в занятую дату, геометрии и кнопку обновления карты', () => {
    const onReloadMap = vi.fn()
    renderTab({
      isLoggedIn: true,
      lastBatch: batch,
      onReloadMap,
      uploadStatus: {
        level: 'success',
        message: 'Загрузка завершена',
        fileResults: [
          { name: 'area.geojson', ok: true },
          { name: 'line.geojson', ok: true },
        ],
        batch,
        appendedToExistingDate: true,
        geometrySummary: { splitCount: 2, blockedCount: 1 },
      },
    })

    expect(screen.getByText('Добавлено к существующим объектам за 27-12-2026')).toBeDefined()
    expect(screen.getByText('Разбито длинных объектов: 2 · Пропущено объектов: 1')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Обновить карту' }))
    expect(onReloadMap).toHaveBeenCalledOnce()
  })

  it('после отката загрузки предлагает вернуть файлы текущей сессии обратно в форму', () => {
    const file = new File(['one'], 'restore.geojson', { type: 'application/geo+json' })
    const onUpload = vi.fn()
    const onResetUpload = vi.fn()
    const { container, rerender } = renderTab({ isLoggedIn: true, onUpload, onResetUpload })

    selectFiles(container, [file])
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }))
    expect(onUpload).toHaveBeenCalledOnce()

    rerender(
      buildTab({
        isLoggedIn: true,
        onUpload,
        onResetUpload,
        uploadStatus: {
          level: 'success',
          message: 'Загрузка завершена',
          batch,
        },
      }),
    )
    expect(screen.queryByText('restore.geojson')).toBeNull()

    rerender(
      buildTab({
        isLoggedIn: true,
        onUpload,
        onResetUpload,
        uploadStatus: {
          level: 'success',
          kind: 'undo',
          message: 'Загрузка отменена: удалено объектов: 3',
        },
      }),
    )

    onResetUpload.mockClear()
    fireEvent.click(screen.getByRole('button', { name: 'Вернуть файлы в форму' }))
    expect(onResetUpload).toHaveBeenCalledOnce()

    rerender(
      buildTab({
        isLoggedIn: true,
        onUpload,
        onResetUpload,
        uploadStatus: null,
      }),
    )
    expect(screen.getByText('restore.geojson')).toBeDefined()
  })

  it('показывает целевые кнопки для ошибок AUTH_REQUIRED и PERMISSION_REQUIRED', () => {
    const onRequireAuth = vi.fn()
    const onGrantDiskAccess = vi.fn()
    const { rerender } = renderTab({
      isLoggedIn: true,
      onRequireAuth,
      onGrantDiskAccess,
      uploadStatus: {
        level: 'error',
        code: 'AUTH_REQUIRED',
        message: 'Сессия истекла',
      },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Войти снова' }))
    expect(onRequireAuth).toHaveBeenCalledOnce()

    rerender(
      buildTab({
        isLoggedIn: true,
        onRequireAuth,
        onGrantDiskAccess,
        uploadStatus: {
          level: 'error',
          code: 'PERMISSION_REQUIRED',
          message: 'Нужен доступ к Диску',
        },
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Выдать доступ к Диску' }))
    expect(onGrantDiskAccess).toHaveBeenCalledOnce()
  })

  it('принимает перетаскивание новых файлов прямо на экран результата', () => {
    const nextFile = new File(['next'], 'dropped.geojson', { type: 'application/geo+json' })
    const onResetUpload = vi.fn()
    const { container } = renderTab({
      isLoggedIn: true,
      onResetUpload,
      uploadStatus: { level: 'success', message: 'Загрузка завершена', batch },
    })

    const resultScreen = container.querySelector('.upload-result-screen') as HTMLElement
    expect(resultScreen).not.toBeNull()
    fireEvent.drop(resultScreen, {
      dataTransfer: { files: [nextFile] },
    })

    expect(onResetUpload).toHaveBeenCalledOnce()
    expect(screen.getByText('dropped.geojson')).toBeDefined()
  })

  it('после отката показывает баннер с заголовком и подписью над формой, не скрывая форму', () => {
    const onReloadMap = vi.fn()
    const { container } = renderTab({
      isLoggedIn: true,
      onReloadMap,
      uploadStatus: {
        level: 'success',
        kind: 'undo',
        message: 'Загрузка отменена: удалено объектов: 3',
        removedCount: 3,
        batch,
      },
    })

    expect(container.querySelector('.upload-report-title')?.textContent).toBe('Загрузка отменена')
    expect(container.querySelector('.upload-report-message')?.textContent).toBe(
      'Удалено объектов: 3 · 27-12-2026',
    )
    expect(screen.queryByText('Загрузка завершена')).toBeNull()
    expect(container.querySelector('.upload-report-stats')).toBeNull()
    expect(screen.getByText('Перетащите файлы сюда')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Загрузить ещё' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Скрыть сводку' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Обновить карту' }))
    expect(onReloadMap).toHaveBeenCalledOnce()
  })

  it('при ошибке называет её в заголовке и показывает причину', () => {
    const { container } = renderTab({
      isLoggedIn: true,
      uploadStatus: { level: 'error', message: 'Нет доступа к Яндекс.Диску' },
    })

    expect(container.querySelector('.upload-report--error')).not.toBeNull()
    expect(screen.getByText('Не удалось загрузить')).toBeDefined()
    expect(screen.getByText('Нет доступа к Яндекс.Диску')).toBeDefined()
  })
})

const makeGeoJsonFile = (features: unknown[], name = 'preview.geojson'): File =>
  new File([JSON.stringify({ type: 'FeatureCollection', features })], name, {
    type: 'application/geo+json',
  })

const polygonFeature = {
  type: 'Feature',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [37.6, 55.7],
        [37.7, 55.7],
        [37.7, 55.8],
        [37.6, 55.7],
      ],
    ],
  },
  properties: { name: 'Квартал', source: 'nspd' },
}

const pointFeature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [37.65, 55.75] },
  properties: { name: 'Точка' },
}

const longLineFeature = {
  type: 'Feature',
  geometry: {
    type: 'LineString',
    coordinates: Array.from({ length: 501 }, (_, index) => [37 + index * 0.0001, 55]),
  },
  properties: { name: 'Длинная линия' },
}

describe('PoligonTab: предпросмотр загрузки', () => {
  it('показывает в карточке файла сводку с размером, мини-превью и без лишних строк', async () => {
    const file = makeGeoJsonFile([polygonFeature])
    const { container } = renderTab({ isLoggedIn: true })
    selectFiles(container, [file])

    expect(
      await screen.findByText(`Объектов: 1, вершин: 4 · ${formatFileSize(file.size)}`),
    ).toBeDefined()
    expect(screen.queryByText(/Границы/)).toBeNull()
    expect(screen.queryByText(/Не переносятся атрибуты/)).toBeNull()
    const thumb = container.querySelector('.upload-file-preview .upload-preview-thumb')
    expect(thumb).not.toBeNull()
    expect(thumb?.getAttribute('height')).toBe('60')
    expect(container.querySelector('.upload-preview-thumb-shape--filled')).not.toBeNull()
    const section = container.querySelector('.upload-files-section')
    expect(section?.querySelector('.upload-selected-files')).not.toBeNull()
    expect(section?.querySelector('.upload-file-preview')).not.toBeNull()
    const info = container.querySelector('.upload-selected-file-info')
    expect(info?.querySelector('.upload-selected-file')?.textContent).toBe('preview.geojson')
    expect(info?.querySelector('.upload-selected-file-meta')?.textContent).toBe(
      `Объектов: 1, вершин: 4 · ${formatFileSize(file.size)}`,
    )
  })

  it('показывает отдельные карточки по нескольким файлам без общего саммари', async () => {
    const areaFile = makeGeoJsonFile([polygonFeature], 'area.geojson')
    const pointFile = makeGeoJsonFile([pointFeature], 'point.geojson')
    const { container } = renderTab({ isLoggedIn: true })
    selectFiles(container, [areaFile, pointFile])

    expect(
      await screen.findByText(`Объектов: 1, вершин: 4 · ${formatFileSize(areaFile.size)}`),
    ).toBeDefined()
    expect(
      screen.getByText(`Объектов: 1, вершин: 1 · ${formatFileSize(pointFile.size)}`),
    ).toBeDefined()
    expect(screen.queryByText('Предпросмотр загрузки')).toBeNull()
    expect(container.querySelectorAll('.upload-file-preview .upload-preview-thumb')).toHaveLength(2)
    expect(container.querySelectorAll('.upload-files-section')).toHaveLength(1)
  })

  it('показывает отчёт о проверке геометрии для линии >500 вершин и не блокирует загрузку', async () => {
    const onUpload = vi.fn()
    const { container } = renderTab({ isLoggedIn: true, onUpload })
    selectFiles(container, [makeGeoJsonFile([longLineFeature])])

    expect(await screen.findByText('Отчёт о проверке геометрии')).toBeDefined()
    expect(screen.queryByText(/Объектов с числом вершин больше 500/)).toBeNull()
    expect(screen.getByText('Объектов: 1, вершин до разбиения: 501, после: 502')).toBeDefined()
    expect(screen.getByText(/Объектов разбито на части: 1/)).toBeDefined()
    expect(screen.queryByText(/Длинная линия — вершин/)).toBeNull()

    const uploadButton = screen.getByRole('button', { name: 'Загрузить' })
    expect(uploadButton.hasAttribute('disabled')).toBe(false)

    fireEvent.click(uploadButton)

    expect(onUpload).toHaveBeenCalledOnce()
  })

  it('убирает предпросмотр при удалении файла', async () => {
    const file = makeGeoJsonFile([polygonFeature], 'area.geojson')
    const { container } = renderTab({ isLoggedIn: true })
    selectFiles(container, [file])
    await screen.findByText(`Объектов: 1, вершин: 4 · ${formatFileSize(file.size)}`)

    fireEvent.click(screen.getByRole('button', { name: 'Удалить файл area.geojson' }))

    expect(container.querySelector('.upload-file-preview')).toBeNull()
    expect(screen.queryByText('area.geojson')).toBeNull()
  })

  it('объединяет ошибки загрузки с карточками файлов и не дублирует список результатов', async () => {
    const first = makeGeoJsonFile([pointFeature], 'first.geojson')
    const second = makeGeoJsonFile([polygonFeature], 'second.geojson')
    const { container, rerender } = renderTab({ isLoggedIn: true })
    selectFiles(container, [first, second])
    await screen.findByText(`Объектов: 1, вершин: 1 · ${formatFileSize(first.size)}`)
    expect(
      screen.getByText(`Объектов: 1, вершин: 4 · ${formatFileSize(second.size)}`),
    ).toBeDefined()

    rerender(
      buildTab({
        isLoggedIn: true,
        uploadStatus: {
          level: 'error',
          message: 'Ошибка загрузки',
          fileResults: [
            { name: 'first.geojson', ok: false, message: 'Нет доступа' },
            { name: 'second.geojson', ok: false, message: 'Нет доступа' },
          ],
        },
      }),
    )

    expect(screen.getByText('Ошибка загрузки')).toBeDefined()
    expect(screen.getAllByText('Нет доступа')).toHaveLength(2)
    expect(screen.getAllByText('first.geojson')).toHaveLength(1)
    expect(screen.getAllByText('second.geojson')).toHaveLength(1)
    expect(container.querySelector('.upload-file-results')).toBeNull()
    expect(container.querySelectorAll('.upload-selected-file-error')).toHaveLength(2)
    expect(container.querySelectorAll('.upload-file-preview')).toHaveLength(2)
    expect(container.querySelectorAll('.upload-file-preview--error')).toHaveLength(2)
    expect(container.querySelectorAll('.upload-preview-thumb')).toHaveLength(0)
  })

  it('после частичной загрузки показывает успешные файлы в статусе, а ошибки — в карточках', async () => {
    const okFile = makeGeoJsonFile([pointFeature], 'ok.geojson')
    const failedFile = makeGeoJsonFile([polygonFeature], 'failed.geojson')
    const { container, rerender } = renderTab({ isLoggedIn: true })
    selectFiles(container, [okFile, failedFile])
    await screen.findByText(`Объектов: 1, вершин: 1 · ${formatFileSize(okFile.size)}`)
    expect(
      screen.getByText(`Объектов: 1, вершин: 4 · ${formatFileSize(failedFile.size)}`),
    ).toBeDefined()

    rerender(
      buildTab({
        isLoggedIn: true,
        uploadStatus: {
          level: 'success',
          message: 'Файлов загружено: 1, с ошибками: 1',
          fileResults: [
            { name: 'ok.geojson', ok: true },
            { name: 'failed.geojson', ok: false, message: 'Ошибка файла' },
          ],
        },
      }),
    )

    expect(container.querySelectorAll('.upload-selected-file')).toHaveLength(1)
    expect(screen.getAllByText('failed.geojson')).toHaveLength(1)
    expect(screen.getAllByText('ok.geojson')).toHaveLength(1)
    expect(
      Array.from(container.querySelectorAll('.upload-file-result-name')).map(
        (node) => node.textContent,
      ),
    ).toEqual(['ok.geojson'])
    expect(screen.getByText('Ошибка файла')).toBeDefined()
    expect(container.querySelector('.upload-file-preview--error')).not.toBeNull()
    expect(container.querySelector('.upload-preview-thumb')).toBeNull()
  })
})
