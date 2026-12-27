// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UploadGeometryReport } from '@/components/UploadGeometryReport'
import { LocaleProvider } from '@/hooks/useLocale'
import type { ProcessResult } from '@/lib/nmap_index'
import { prepareUploadResult } from '@/lib/upload_geometry'
import { summarizeProcessResult } from '@/lib/upload_preview'

const makeLine = (count: number): number[][] =>
  Array.from({ length: count }, (_, index) => [37 + index * 0.0001, 55])

const renderReport = (result: ProcessResult, fileName = 'data.geojson') => {
  const prepared = prepareUploadResult(result)
  const summary = summarizeProcessResult(prepared)
  return render(
    <LocaleProvider>
      <UploadGeometryReport fileName={fileName} summary={summary} />
    </LocaleProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('UploadGeometryReport', () => {
  it('показывает предупреждение о лимите, отчёт и точное число вершин каждого объекта', () => {
    const line = makeLine(501)
    renderReport({
      paths: { line },
      points: { line: { coords: line[0], desc: 'Длинная линия' } },
      metadata: [],
    })

    expect(screen.getByText('Объектов с числом вершин больше 500: 1')).toBeDefined()
    expect(screen.getByText('Длинная линия — вершин: 501')).toBeDefined()
    expect(screen.getByText('Отчёт о проверке геометрии')).toBeDefined()
    expect(screen.getByText('Объектов: 1, вершин до разбиения: 501, после: 502')).toBeDefined()
    expect(
      screen.getByText(/Длинная линия — вершин: 501; замечания: .*разбит на части: 2 \(500, 2\)/),
    ).toBeDefined()
  })

  it('показывает причину, по которой объект не будет загружен', () => {
    const ring: number[][] = []
    for (let index = 0; index < 600; index += 1) {
      const angle = (2 * Math.PI * index) / 600
      ring.push([
        Number((37.6 + Math.cos(angle) * 0.1).toFixed(8)),
        Number((55.7 + Math.sin(angle) * 0.1).toFixed(8)),
      ])
    }
    ring.push([...ring[0]])
    ring[10] = [...(ring[300] ?? ring[10])]
    renderReport({
      paths: { broken: ring },
      points: { broken: { coords: ring[0], desc: 'Битый контур' } },
      metadata: [],
    })

    expect(screen.getByText(/Битый контур — вершин: 601; замечания:/)).toBeDefined()
    expect(screen.getByText(/не будет загружено: нельзя разбить без новых точек/)).toBeDefined()
    expect(screen.getByText(/Объектов не будет загружено: 1/)).toBeDefined()
  })

  it('копирует отчёт в буфер обмена', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const line = makeLine(501)
    renderReport({
      paths: { line },
      points: { line: { coords: line[0], desc: 'Длинная линия' } },
      metadata: [],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Скопировать отчёт' }))

    await waitFor(() => expect(writeText).toHaveBeenCalledOnce())
    expect(writeText.mock.calls[0]?.[0]).toContain('Файл: data.geojson')
    expect(writeText.mock.calls[0]?.[0]).toContain('Длинная линия — вершин: 501')
    expect(await screen.findByText('Отчёт скопирован')).toBeDefined()
  })

  it('выгружает отчёт файлом с префиксом yamapper-', () => {
    const createObjectURL = vi.fn(() => 'blob:report')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true })
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push(this.download)
    })
    const line = makeLine(501)
    renderReport(
      {
        paths: { line },
        points: { line: { coords: line[0], desc: 'Длинная линия' } },
        metadata: [],
      },
      'my-data.geojson',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Скачать отчёт' }))

    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(downloads).toEqual(['yamapper-geometry-report-my-data.txt'])
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:report')
  })
})
