import { describe, expect, it } from 'vitest'
import type { ProcessResult } from '@/lib/nmap_index'
import {
  buildPreviewShapePath,
  buildUploadPreviewShapes,
  formatPreviewAttributes,
  formatPreviewBounds,
  summarizeProcessResult,
} from '@/lib/upload_preview'

const emptyResult = (): ProcessResult => ({ paths: {}, points: {}, metadata: [] })

describe('summarizeProcessResult', () => {
  it('считает объекты, вершины и границы, помечает объекты длиннее 500 вершин', () => {
    const longPath = Array.from({ length: 501 }, (_, index) => [37 + index * 0.001, 55])
    const exactLimit = Array.from({ length: 500 }, () => [37, 55])
    const result: ProcessResult = {
      paths: {
        line: longPath,
        polygon: [
          [37, 55],
          [38, 55],
          [38, 56],
          [37, 55],
        ],
        exact: exactLimit,
      },
      points: {
        line: { coords: [37.5, 55.25], desc: 'Длинная линия' },
      },
      metadata: [],
      ignoredAttributes: { layer: 1, source: 2 },
    }

    const summary = summarizeProcessResult(result)

    expect(summary.objectCount).toBe(3)
    expect(summary.vertexCount).toBe(501 + 4 + 500)
    expect(summary.maxVertexCount).toBe(501)
    expect(summary.bounds).toEqual({ minLon: 37, minLat: 55, maxLon: 38, maxLat: 56 })
    expect(summary.overLimitObjects).toEqual([
      { id: 'line', label: 'Длинная линия', vertexCount: 501 },
    ])
    expect(summary.ignoredAttributes).toEqual([
      { key: 'source', count: 2 },
      { key: 'layer', count: 1 },
    ])
  })

  it('берёт границы и у точечных объектов без путей', () => {
    const result: ProcessResult = {
      paths: {},
      points: {
        first: { coords: [37, 55], desc: 'Первая' },
        second: { coords: [38.5, 56.25], desc: 'Вторая' },
      },
      metadata: [],
    }

    const summary = summarizeProcessResult(result)

    expect(summary.objectCount).toBe(0)
    expect(summary.vertexCount).toBe(0)
    expect(summary.bounds).toEqual({ minLon: 37, minLat: 55, maxLon: 38.5, maxLat: 56.25 })
  })

  it('подставляет id вместо пустого названия объекта', () => {
    const result: ProcessResult = {
      paths: { 'object-1': Array.from({ length: 501 }, () => [37, 55]) },
      points: { 'object-1': { coords: [37, 55], desc: '   ' } },
      metadata: [],
    }

    expect(summarizeProcessResult(result).overLimitObjects).toEqual([
      { id: 'object-1', label: 'object-1', vertexCount: 501 },
    ])
  })

  it('берёт объекты сверх лимита из отчёта валидации, даже если они уже разбиты', () => {
    const result: ProcessResult = {
      paths: {
        part1: Array.from({ length: 500 }, () => [37, 55]),
        part2: Array.from({ length: 2 }, () => [37, 55]),
      },
      points: {},
      metadata: [],
      validation: {
        objects: [
          {
            id: 'line',
            label: 'Длинная линия',
            vertexCount: 501,
            maxPartVertexCount: 500,
            closed: false,
            issues: [{ code: 'OVER_LIMIT', count: 1 }],
            split: { partCount: 2, partVertexCounts: [500, 2] },
          },
        ],
        issueObjectCount: 1,
        splitObjectCount: 1,
        blockedObjectCount: 0,
        overLimitObjectCount: 1,
        vertexCountBefore: 501,
        vertexCountAfter: 502,
      },
    }

    const summary = summarizeProcessResult(result)

    expect(summary.objectCount).toBe(2)
    expect(summary.overLimitObjects).toEqual([
      { id: 'line', label: 'Длинная линия', vertexCount: 501 },
    ])
    expect(summary.validation).toBe(result.validation)
  })

  it('возвращает пустую сводку для пустого результата', () => {
    expect(summarizeProcessResult(emptyResult())).toEqual({
      objectCount: 0,
      vertexCount: 0,
      bounds: null,
      maxVertexCount: 0,
      overLimitObjects: [],
      ignoredAttributes: [],
    })
  })
})

describe('formatPreviewBounds и formatPreviewAttributes', () => {
  it('форматирует границы в порядке широта, долгота', () => {
    expect(formatPreviewBounds({ minLon: 37.6, minLat: 55.7, maxLon: 37.7, maxLat: 55.8 })).toBe(
      '55.70000, 37.60000 — 55.80000, 37.70000',
    )
  })

  it('перечисляет атрибуты с количеством объектов', () => {
    expect(
      formatPreviewAttributes([
        { key: 'source', count: 2 },
        { key: 'layer', count: 1 },
      ]),
    ).toBe('source (2), layer (1)')
  })
})

describe('buildUploadPreviewShapes', () => {
  const bounds = { minLon: 37, minLat: 55, maxLon: 38, maxLat: 56 }

  it('проецирует замкнутый контур и линию в квадрат превью', () => {
    const result: ProcessResult = {
      paths: {
        polygon: [
          [37, 55],
          [38, 55],
          [38, 56],
          [37, 55],
        ],
        line: [
          [37, 55],
          [38, 56],
        ],
      },
      points: {},
      metadata: [],
    }

    const shapes = buildUploadPreviewShapes(result, bounds)

    expect(shapes).toHaveLength(2)
    expect(shapes[0]).toMatchObject({ id: 'polygon', closed: true })
    expect(shapes[1]).toMatchObject({ id: 'line', closed: false })
    for (const shape of shapes) {
      for (const point of shape.points) {
        expect(point.x).toBeGreaterThanOrEqual(6)
        expect(point.x).toBeLessThanOrEqual(94)
        expect(point.y).toBeGreaterThanOrEqual(6)
        expect(point.y).toBeLessThanOrEqual(94)
      }
    }
  })

  it('ставит одиночную точку в центр превью', () => {
    const result: ProcessResult = {
      paths: { point: [[37, 55]] },
      points: {},
      metadata: [],
    }

    const [shape] = buildUploadPreviewShapes(result, {
      minLon: 37,
      minLat: 55,
      maxLon: 37,
      maxLat: 55,
    })

    expect(shape?.points).toEqual([{ x: 50, y: 50 }])
  })

  it('прореживает длинный путь до 64 точек, сохраняя концы', () => {
    const result: ProcessResult = {
      paths: {
        line: Array.from({ length: 200 }, (_, index) => [37 + index * 0.001, 55]),
      },
      points: {},
      metadata: [],
    }
    const lineBounds = { minLon: 37, minLat: 55, maxLon: 37.199, maxLat: 55 }

    const [shape] = buildUploadPreviewShapes(result, lineBounds)

    expect(shape?.points).toHaveLength(64)
    expect(shape?.points[0]?.x).toBeCloseTo(6, 5)
    expect(shape?.points[63]?.x).toBeCloseTo(94, 5)
  })

  it('ограничивает число фигур в превью', () => {
    const paths = Object.fromEntries(
      Array.from({ length: 70 }, (_, index) => [
        `object-${index}`,
        [
          [37, 55],
          [38, 56],
        ],
      ]),
    )
    const result: ProcessResult = { paths, points: {}, metadata: [] }

    expect(buildUploadPreviewShapes(result, bounds)).toHaveLength(60)
  })

  it('возвращает пустой список без границ', () => {
    expect(buildUploadPreviewShapes(emptyResult(), null)).toEqual([])
  })
})

describe('buildPreviewShapePath', () => {
  it('строит SVG-команду и закрывает контур модификатором Z', () => {
    expect(
      buildPreviewShapePath({
        id: 'shape',
        points: [
          { x: 1.234, y: 5.678 },
          { x: 7, y: 8 },
        ],
        closed: true,
      }),
    ).toBe('M 1.23 5.68 L 7.00 8.00 Z')
  })

  it('не закрывает линию', () => {
    expect(
      buildPreviewShapePath({
        id: 'line',
        points: [
          { x: 1, y: 2 },
          { x: 3, y: 4 },
        ],
        closed: false,
      }),
    ).toBe('M 1.00 2.00 L 3.00 4.00')
  })
})
