// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UploadGeometryReport } from '@/components/UploadGeometryReport'
import { LocaleProvider } from '@/hooks/useLocale'
import type { ProcessResult } from '@/lib/nmap_index'
import { prepareUploadResult } from '@/lib/upload_geometry'
import { summarizeProcessResult } from '@/lib/upload_preview'

const makeLine = (count: number): number[][] =>
  Array.from({ length: count }, (_, index) => [37 + index * 0.0001, 55])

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
      screen.getByText(/Длинная линия — вершин: 501; замечания: .*разбит на части: 2 \(500, 2\)/),
    ).toBeDefined()
    expect(screen.queryByRole('button')).toBeNull()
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
})
