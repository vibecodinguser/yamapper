// @vitest-environment happy-dom

import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoligonTab } from '@/components/PoligonTab'
import { UploadFileCrs } from '@/components/UploadFileCrs'
import { LocaleProvider } from '@/hooks/useLocale'
import { OccupiedDatesProvider } from '@/hooks/useOccupiedDates'
import { useUploadPreview } from '@/hooks/useUploadPreview'
import { AUTO_CRS, type CrsSelection } from '@/lib/crs'

const renderWithLocale = (ui: React.ReactElement) => render(<LocaleProvider>{ui}</LocaleProvider>)

const selectFiles = (container: HTMLElement, files: File[]): void => {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')
  expect(input).not.toBeNull()
  fireEvent.change(input as HTMLInputElement, { target: { files } })
}

afterEach(() => {
  cleanup()
})

describe('UploadFileCrs', () => {
  it('выбирает пресет и отдаёт manual CRS', () => {
    const onChange = vi.fn()
    renderWithLocale(<UploadFileCrs selection={AUTO_CRS} disabled={false} onChange={onChange} />)

    const select = screen.getByRole('combobox', { name: 'Система координат' })
    fireEvent.change(select, { target: { value: 'web-mercator' } })

    expect(onChange).toHaveBeenCalledWith({ kind: 'manual', value: 'EPSG:3857' })
  })

  it('применяет пользовательскую EPSG/proj-строку', () => {
    const onChange = vi.fn()
    renderWithLocale(<UploadFileCrs selection={AUTO_CRS} disabled={false} onChange={onChange} />)

    const select = screen.getByRole('combobox', { name: 'Система координат' })
    fireEvent.change(select, { target: { value: '__custom__' } })

    const input = screen.getByRole('textbox', { name: 'Другая система (EPSG или proj-строка)' })
    fireEvent.change(input, { target: { value: 'EPSG:32637' } })
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }))

    expect(onChange).toHaveBeenCalledWith({ kind: 'manual', value: 'EPSG:32637' })
  })

  it('подставляет определённую систему в дропдаун и называет авто «Авто»', () => {
    const { rerender } = renderWithLocale(
      <UploadFileCrs selection={AUTO_CRS} disabled={false} onChange={vi.fn()} />,
    )
    const select = screen.getByRole('combobox', { name: 'Система координат' }) as HTMLSelectElement
    expect(select.querySelector('option[value="auto"]')?.textContent).toBe('Авто')

    rerender(
      <LocaleProvider>
        <UploadFileCrs
          selection={AUTO_CRS}
          disabled={false}
          report={{
            status: 'detected',
            label: 'WGS 84 / Pseudo-Mercator',
            definition: 'EPSG:3857',
          }}
          onChange={vi.fn()}
        />
      </LocaleProvider>,
    )

    expect(select.value).toBe('web-mercator')
    expect(select.querySelector('option[value="web-mercator"]')?.textContent).toBe(
      'Web Mercator (EPSG:3857)',
    )
  })

  it('показывает определённую систему без пресета отдельным пунктом', () => {
    renderWithLocale(
      <UploadFileCrs
        selection={AUTO_CRS}
        disabled={false}
        report={{
          status: 'detected',
          label: 'Местная система',
          definition: 'PROJCS["Местная система"]',
        }}
        onChange={vi.fn()}
      />,
    )

    const select = screen.getByRole('combobox', { name: 'Система координат' }) as HTMLSelectElement
    expect(select.value).toBe('__detected__')
    expect(select.querySelector('option[value="__detected__"]')?.textContent).toBe(
      'Местная система',
    )
  })

  it('показывает отчёт по CRS и предупреждение об отсутствии .prj', () => {
    renderWithLocale(
      <UploadFileCrs
        selection={AUTO_CRS}
        disabled={false}
        report={{ status: 'assumed', label: 'WGS 84', warning: 'MISSING_PRJ' }}
        bounds={{ minLon: 37.6, minLat: 55.7, maxLon: 37.7, maxLat: 55.8 }}
        onChange={vi.fn()}
      />,
    )

    expect(screen.getByText(/Система координат не указана/)).toBeTruthy()
    expect(screen.getByText(/В файле нет \.prj/)).toBeTruthy()
    expect(screen.getByText(/bbox: 55\.70000, 37\.60000/)).toBeTruthy()
  })
})

describe('загрузка: CRS в предпросмотре и форме', () => {
  it('пересчитывает предпросмотр при смене CRS для проекционных координат', async () => {
    const projected = new File(
      [
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [4187572.076865048, 7509955.142338095] },
              properties: { name: 'Проекционная' },
            },
          ],
        }),
      ],
      'projected.geojson',
      { type: 'application/geo+json' },
    )
    const file = { name: 'projected.geojson', arrayBuffer: () => projected.arrayBuffer() } as File

    const { result, rerender } = renderHook(
      ({ selections }: { selections: Record<string, CrsSelection> }) =>
        useUploadPreview([{ id: '1', file, error: null }], selections),
      { initialProps: { selections: {} } },
    )

    await waitFor(() => expect(result.current.previews['1']?.status).toBe('error'))

    rerender({ selections: { 1: { kind: 'manual', value: 'EPSG:3857' } } })

    await waitFor(() => {
      const preview = result.current.previews['1']
      expect(preview?.status).toBe('ready')
      if (preview?.status !== 'ready') return
      expect(preview.crs).toEqual({ status: 'manual', label: 'EPSG:3857' })
      expect(preview.summary.bounds?.minLon).toBeCloseTo(37.6176, 4)
      expect(preview.summary.bounds?.minLat).toBeCloseTo(55.7558, 4)
    })
  })

  it('показывает выбор CRS для GeoJSON, скрывает для GPX и передаёт выбор в загрузку', async () => {
    const onUpload = vi.fn()
    const geojson = new File(
      [
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [37.6, 55.7] },
              properties: { name: 'Точка' },
            },
          ],
        }),
      ],
      'map.geojson',
      { type: 'application/geo+json' },
    )
    const gpx = new File(
      [
        '<?xml version="1.0"?><gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1">' +
          '<wpt lat="55.7" lon="37.6"><name>Точка</name></wpt></gpx>',
      ],
      'track.gpx',
      { type: 'application/gpx+xml' },
    )

    const { container } = renderWithLocale(
      <OccupiedDatesProvider isLoggedIn>
        <PoligonTab
          isUploading={false}
          progress={0}
          currentFileName={null}
          uploadStatus={null}
          isLoggedIn
          onRequireAuth={vi.fn()}
          onUpload={onUpload}
          onCancelUpload={vi.fn()}
          onResetUpload={vi.fn()}
        />
      </OccupiedDatesProvider>,
    )

    selectFiles(container, [geojson, gpx])

    expect(screen.getAllByRole('combobox', { name: 'Система координат' })).toHaveLength(1)
    fireEvent.change(screen.getByRole('combobox', { name: 'Система координат' }), {
      target: { value: 'web-mercator' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить' }))

    expect(onUpload).toHaveBeenCalledOnce()
    const input = onUpload.mock.calls[0]?.[0] as {
      files: File[]
      date: string
      crsByFile?: ReadonlyMap<File, CrsSelection>
    }
    expect(input.files).toEqual([geojson, gpx])
    expect(input.crsByFile?.get(geojson)).toEqual({ kind: 'manual', value: 'EPSG:3857' })
  })
})
