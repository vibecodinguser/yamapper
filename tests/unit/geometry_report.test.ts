import { describe, expect, it } from 'vitest'
import {
  buildGeometryReportText,
  formatGeometryIssue,
  formatGeometryObjectLine,
} from '@/lib/geometry_report'
import type { GeometryValidationReport } from '@/lib/geometry_validation'
import { createTranslator } from '@/lib/i18n'

const t = createTranslator('ru')

const report: GeometryValidationReport = {
  objects: [
    {
      id: 'line',
      label: 'Дорога',
      vertexCount: 501,
      maxPartVertexCount: 500,
      closed: false,
      issues: [{ code: 'OVER_LIMIT', count: 1 }],
      split: { partCount: 2, partVertexCounts: [500, 2] },
    },
    {
      id: 'dirty',
      label: 'Битый контур',
      vertexCount: 12,
      maxPartVertexCount: 12,
      closed: true,
      issues: [
        { code: 'ZERO_LENGTH_SEGMENT', count: 2, index: 3 },
        { code: 'CANNOT_SPLIT', count: 1 },
      ],
      blocked: true,
    },
  ],
  issueObjectCount: 2,
  splitObjectCount: 1,
  blockedObjectCount: 1,
  overLimitObjectCount: 1,
  vertexCountBefore: 513,
  vertexCountAfter: 502,
}

describe('formatGeometryIssue и formatGeometryObjectLine', () => {
  it('переводит замечания и добавляет количество повторов', () => {
    expect(formatGeometryIssue({ code: 'SELF_INTERSECTION', count: 1 }, t)).toBe('самопересечение')
    expect(formatGeometryIssue({ code: 'ZERO_LENGTH_SEGMENT', count: 2 }, t)).toBe(
      'нулевой сегмент ×2',
    )
    expect(formatGeometryIssue({ code: 'OVER_LIMIT', count: 1 }, t)).toBe('больше 500 вершин')
  })

  it('показывает точное число вершин, разбиение и причину блокировки', () => {
    expect(formatGeometryObjectLine(report.objects[0], t)).toBe(
      'Дорога — вершин: 501; замечания: больше 500 вершин; разбит на части: 2 (500, 2)',
    )
    expect(formatGeometryObjectLine(report.objects[1], t)).toBe(
      'Битый контур — вершин: 12; замечания: нулевой сегмент ×2, нельзя разбить без новых точек; не будет загружено: нельзя разбить без новых точек',
    )
  })
})

describe('buildGeometryReportText', () => {
  it('собирает текстовый отчёт со сводкой и всеми объектами', () => {
    const text = buildGeometryReportText(report, 'data.geojson', t)

    expect(text).toContain('Файл: data.geojson')
    expect(text).toContain('Отчёт о проверке геометрии')
    expect(text).toContain('Объектов: 2, вершин до разбиения: 513, после: 502')
    expect(text).not.toContain('Объектов с числом вершин больше 500')
    expect(text).toContain('Объектов с замечаниями: 2')
    expect(text).toContain('Объектов разбито на части: 1')
    expect(text).toContain('Объектов не будет загружено: 1')
    expect(text).toContain('- Дорога — вершин: 501')
    expect(text).toContain('- Битый контур — вершин: 12')
  })
})
