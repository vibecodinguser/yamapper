// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UploadGeometryReport } from '@/components/UploadGeometryReport'
import { LocaleProvider } from '@/hooks/useLocale'
import type { ProcessResult } from '@/lib/nmap_index'
import { prepareUploadResult } from '@/lib/upload_geometry'
import { summarizeProcessResult } from '@/lib/upload_preview'

const makeLine = (count: number): [number, number][] =>
  Array.from({ length: count }, (_, index): [number, number] => [37 + index * 0.0001, 55])

const renderReport = (result: ProcessResult) => {
  const prepared = prepareUploadResult(result)
  const summary = summarizeProcessResult(prepared)
  return render(
    <LocaleProvider>
      <UploadGeometryReport summary={summary} />
    </LocaleProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('UploadGeometryReport', () => {
  it('показывает статистику и точное число вершин каждого объекта без кнопок', () => {
    const line = makeLine(501)
    renderReport({
      paths: { line },
      points: { line: { coords: line[0], desc: 'Длинная линия' } },
      metadata: [],
    })

    expect(screen.queryByText(/Объектов с числом вершин больше 500/)).toBeNull()
    expect(screen.getByText('Отчёт о проверке геометрии')).toBeDefined()
    expect(screen.getByText('Объектов: 1, вершин до разбиения: 501, после: 502')).toBeDefined()
    expect(
      screen.getByText(
        'Объектов с замечаниями: 1 · Объектов разбито на части: 1 · Объектов не будет загружено: 0',
      ),
    ).toBeDefined()
    expect(screen.queryByText(/Длинная линия — вершин/)).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('показывает разбиение без предупреждающей подсветки', () => {
    const line: [number, number][] = Array.from({ length: 501 }, (_, index) => [
      37 + index * 0.0002,
      55 + (index % 2) * 0.0002,
    ])
    const { container } = renderReport({
      paths: { line },
      points: { line: { coords: line[0], desc: 'Зигзаг' } },
      metadata: [],
    })

    const report = container.querySelector('.upload-geometry-report')
    expect(report).not.toBeNull()
    expect(report?.classList.contains('upload-geometry-report--warning')).toBe(false)
    expect(screen.getByText(/Объектов с замечаниями: 0/)).toBeDefined()
    expect(screen.getByText(/Объектов разбито на части: 1/)).toBeDefined()
  })

  it('подсвечивает отчёт, если у объекта есть замечания геометрии', () => {
    const line: [number, number][] = [
      [37, 55],
      [37.001, 55],
      [37.002, 55],
    ]
    const { container } = renderReport({
      paths: { line },
      points: { line: { coords: line[0], desc: 'Линия с лишней вершиной' } },
      metadata: [],
    })

    const report = container.querySelector('.upload-geometry-report')
    expect(report?.classList.contains('upload-geometry-report--warning')).toBe(true)
    expect(screen.getByText(/Объектов с замечаниями: 1/)).toBeDefined()
  })

  it('показывает причину, по которой объект не будет загружен', () => {
    const ring: [number, number][] = []
    for (let index = 0; index < 600; index += 1) {
      const angle = (2 * Math.PI * index) / 600
      ring.push([
        Number((37.6 + Math.cos(angle) * 0.1).toFixed(8)),
        Number((55.7 + Math.sin(angle) * 0.1).toFixed(8)),
      ])
    }
    ring.push([...ring[0]])
    ring[10] = [...(ring[300] ?? ring[10])]
    const { container } = renderReport({
      paths: { broken: ring },
      points: { broken: { coords: ring[0], desc: 'Битый контур' } },
      metadata: [],
    })

    expect(screen.queryByText(/Битый контур — вершин/)).toBeNull()
    expect(screen.getByText(/Объектов не будет загружено: 1/)).toBeDefined()
    expect(container.querySelector('.upload-geometry-report--warning')).not.toBeNull()
  })

  it('не рендерится, когда в геометрии нет замечаний и разбиений', () => {
    const cleanLine: [number, number][] = [
      [37.6, 55.7],
      [37.7, 55.8],
    ]
    const { container } = renderReport({
      paths: { cleanLine },
      points: { cleanLine: { coords: cleanLine[0], desc: 'Обычная линия' } },
      metadata: [],
    })

    expect(container.querySelector('.upload-geometry-report')).toBeNull()
  })
})
