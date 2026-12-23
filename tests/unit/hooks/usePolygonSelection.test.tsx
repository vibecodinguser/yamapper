// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '@/hooks/useLocale'
import { usePolygonSelection } from '@/hooks/usePolygonSelection'
import type { UploadStatus } from '@/lib/upload_logs'

const wrapper = ({ children }: { children: ReactNode }) => (
  <LocaleProvider>{children}</LocaleProvider>
)

const renderSelection = (uploadStatus: UploadStatus | null = null, onFilesAdded?: () => void) =>
  renderHook(
    ({ status }) =>
      usePolygonSelection({
        uploadStatus: status,
        onFilesAdded,
      }),
    {
      initialProps: { status: uploadStatus },
      wrapper,
    },
  )

describe('usePolygonSelection', () => {
  it('добавляет файлы и помечает пустые и неподдерживаемые', () => {
    const { result } = renderSelection()
    const valid = new File(['{}'], 'ok.geojson', { type: 'application/geo+json' })
    const empty = new File([], 'empty.geojson', { type: 'application/geo+json' })
    const unsupported = new File(['x'], 'notes.txt', { type: 'text/plain' })

    act(() => result.current.addFiles([valid, empty, unsupported]))

    expect(result.current.selectedFiles.map((entry) => entry.file.name)).toEqual([
      'ok.geojson',
      'empty.geojson',
      'notes.txt',
    ])
    expect(result.current.selectedFiles.map((entry) => entry.error)).toEqual([
      null,
      'Пустой файл',
      'Неподдерживаемый формат',
    ])
    expect(result.current.hasFiles).toBe(true)
    expect(result.current.hasInvalidFiles).toBe(true)
  })

  it('не дублирует уже выбранные файлы и показывает уведомление', () => {
    const onFilesAdded = vi.fn()
    const { result } = renderSelection(null, onFilesAdded)
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })

    act(() => result.current.addFiles([first]))
    act(() => result.current.addFiles([first, second]))

    expect(result.current.selectedFiles.map((entry) => entry.file.name)).toEqual([
      'first.geojson',
      'second.gpx',
    ])
    expect(result.current.selectionNotice).toBe('Файл уже добавлен: first.geojson')
    expect(onFilesAdded).toHaveBeenCalledTimes(2)
  })

  it('не вызывает onFilesAdded, если добавлены только дубликаты', () => {
    const onFilesAdded = vi.fn()
    const { result } = renderSelection(null, onFilesAdded)
    const file = new File(['one'], 'first.geojson', { type: 'application/geo+json' })

    act(() => result.current.addFiles([file]))
    onFilesAdded.mockClear()
    act(() => result.current.addFiles([file]))

    expect(result.current.selectedFiles).toHaveLength(1)
    expect(onFilesAdded).not.toHaveBeenCalled()
  })

  it('удаляет файл, очищает список и уведомление', () => {
    const { result } = renderSelection()
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })

    act(() => result.current.addFiles([first]))
    act(() => result.current.addFiles([first]))
    const firstId = result.current.selectedFiles[0].id

    act(() => result.current.removeFile(firstId))
    expect(result.current.selectedFiles).toHaveLength(0)
    expect(result.current.selectionNotice).toBeNull()

    act(() => result.current.addFiles([first, second]))
    act(() => result.current.clearFiles())
    expect(result.current.selectedFiles).toHaveLength(0)
    expect(result.current.hasFiles).toBe(false)
  })

  it('оставляет только неуспешные файлы при частичной загрузке', () => {
    const first = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const second = new File(['two'], 'second.gpx', { type: 'application/gpx+xml' })
    const { result, rerender } = renderSelection()

    act(() => result.current.addFiles([first, second]))
    rerender({
      status: {
        level: 'success',
        message: 'Файлов загружено: 1, с ошибками: 1',
        fileResults: [
          { name: 'first.geojson', ok: true },
          { name: 'second.gpx', ok: false, message: 'Ошибка' },
        ],
      },
    })

    expect(result.current.selectedFiles.map((entry) => entry.file.name)).toEqual(['second.gpx'])
  })

  it('очищает все файлы после успешной загрузки', () => {
    const file = new File(['one'], 'first.geojson', { type: 'application/geo+json' })
    const { result, rerender } = renderSelection()

    act(() => result.current.addFiles([file]))
    rerender({ status: { level: 'success', message: 'Загрузка завершена' } })

    expect(result.current.selectedFiles).toHaveLength(0)
  })
})
