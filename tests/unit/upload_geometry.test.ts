import { describe, expect, it } from 'vitest'
import { processFile } from '@/lib/converters'
import { processGeoJsonData } from '@/lib/converters/geojson'
import type { ProcessResult } from '@/lib/nmap_index'
import { hasUploadableObjects, prepareUploadResult } from '@/lib/upload_geometry'

const makeLine = (count: number): number[][] =>
  Array.from({ length: count }, (_, index) => [37 + index * 0.0001, 55 + (index % 2) * 0.0001])

const makeCircleRing = (vertexCount: number): number[][] => {
  const ring: number[][] = []
  for (let index = 0; index < vertexCount; index += 1) {
    const angle = (2 * Math.PI * index) / vertexCount
    ring.push([
      Number((37.6 + Math.cos(angle) * 0.1).toFixed(8)),
      Number((55.7 + Math.sin(angle) * 0.1).toFixed(8)),
    ])
  }
  ring.push([...ring[0]])
  return ring
}

const makeResult = (
  paths: Record<string, number[][]>,
  points: ProcessResult['points'] = {},
): ProcessResult => ({
  paths,
  points,
  metadata: [],
})

describe('prepareUploadResult', () => {
  it('оставляет объекты не длиннее 500 вершин без изменений', () => {
    const path = [
      [37, 55],
      [38, 55],
      [38, 56],
      [37, 55],
    ]
    const result = makeResult(
      { object: path },
      { object: { coords: [37.5, 55.3], desc: 'Квартал' } },
    )

    const prepared = prepareUploadResult(result)

    expect(prepared.paths).toEqual({ object: path })
    expect(prepared.points).toEqual(result.points)
    expect(prepared.validation).toMatchObject({
      issueObjectCount: 0,
      splitObjectCount: 0,
      blockedObjectCount: 0,
      overLimitObjectCount: 0,
      vertexCountBefore: 4,
      vertexCountAfter: 4,
    })
    expect(prepared.validation?.objects[0]).toMatchObject({
      id: 'object',
      label: 'Квартал',
      vertexCount: 4,
      closed: true,
      issues: [],
    })
  })

  it('разбивает линию >500 вершин и сохраняет название с номером части', () => {
    const line = makeLine(501)
    const result = makeResult(
      { line },
      { line: { coords: line[0] as [number, number], desc: 'Дорога' } },
    )

    const prepared = prepareUploadResult(result)

    const pathIds = Object.keys(prepared.paths)
    expect(pathIds).toHaveLength(2)
    expect(prepared.paths[pathIds[0]]?.length).toBe(500)
    expect(prepared.paths[pathIds[1]]?.length).toBe(2)
    expect(prepared.paths[pathIds[0]]?.at(-1)).toEqual(prepared.paths[pathIds[1]]?.[0])
    expect(prepared.points[pathIds[0]]?.desc).toBe('Дорога (1/2)')
    expect(prepared.points[pathIds[1]]?.desc).toBe('Дорога (2/2)')
    expect(prepared.validation).toMatchObject({
      issueObjectCount: 0,
      splitObjectCount: 1,
      overLimitObjectCount: 1,
      blockedObjectCount: 0,
      vertexCountBefore: 501,
      vertexCountAfter: 502,
    })
    expect(prepared.validation?.objects[0]?.split).toEqual({
      partCount: 2,
      partVertexCounts: [500, 2],
    })
  })

  it('разбивает полигон >500 вершин по диагонали и сохраняет название', () => {
    const ring = makeCircleRing(600)
    const result = makeResult(
      { polygon: ring },
      { polygon: { coords: ring[0] as [number, number], desc: 'Участок' } },
    )

    const prepared = prepareUploadResult(result)

    const pathIds = Object.keys(prepared.paths)
    expect(pathIds).toHaveLength(2)
    for (const id of pathIds) {
      expect(prepared.paths[id]?.length).toBeLessThanOrEqual(500)
      expect(prepared.paths[id]?.[0]).toEqual(prepared.paths[id]?.at(-1))
    }
    expect(prepared.points[pathIds[0]]?.desc).toBe('Участок (1/2)')
    expect(prepared.points[pathIds[1]]?.desc).toBe('Участок (2/2)')
    expect(prepared.validation?.objects[0]?.split?.partCount).toBe(2)
  })

  it('не загружает объект, который нельзя разбить без новых координат, и пишет причину', () => {
    const ring = makeCircleRing(600)
    const broken = ring.map((point) => [...point])
    broken[10] = [...(broken[300] ?? broken[10])]
    const result = makeResult(
      { broken },
      { broken: { coords: broken[0] as [number, number], desc: 'Битый контур' } },
    )

    const prepared = prepareUploadResult(result)

    expect(prepared.paths).toEqual({})
    expect(prepared.points).toEqual({})
    expect(hasUploadableObjects(prepared)).toBe(false)
    expect(prepared.validation).toMatchObject({
      blockedObjectCount: 1,
      splitObjectCount: 0,
      issueObjectCount: 1,
    })
    const object = prepared.validation?.objects[0]
    expect(object).toMatchObject({ id: 'broken', label: 'Битый контур', blocked: true })
    expect(object?.issues.map((issue) => issue.code)).toContain('CANNOT_SPLIT')
  })

  it('не удаляет дубли вершин и фиксирует замечания в отчёте', () => {
    const ring = [
      [37, 55],
      [38, 55],
      [38, 55],
      [38, 56],
      [37, 55],
    ]
    const result = makeResult({ dirty: ring })

    const prepared = prepareUploadResult(result)

    expect(prepared.paths.dirty).toEqual(ring)
    expect(prepared.validation?.objects[0]?.issues.map((issue) => issue.code)).toEqual([
      'ZERO_LENGTH_SEGMENT',
      'DUPLICATE_VERTEX',
    ])
    expect(prepared.validation?.issueObjectCount).toBe(1)
  })
})

describe('processFile: отчёт валидатора и разбиение', () => {
  const toBuffer = (data: unknown): ArrayBuffer =>
    new TextEncoder().encode(JSON.stringify(data)).buffer as ArrayBuffer

  const featureCollection = (geometry: unknown, properties: Record<string, unknown> = {}) => ({
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry,
        properties,
      },
    ],
  })

  it('передаёт незамкнутое кольцо и дубли вершин в отчёт, не удаляя их', () => {
    const raw = processGeoJsonData({
      data: featureCollection(
        {
          type: 'Polygon',
          coordinates: [
            [
              [37, 55],
              [38, 55],
              [38, 55],
              [38, 56],
            ],
          ],
        },
        { name: 'Грязный участок' },
      ) as Parameters<typeof processGeoJsonData>[0]['data'],
      fileDesc: 'dirty.geojson',
    })
    const result = prepareUploadResult(raw)

    const path = Object.values(result.paths)[0]
    expect(path).toEqual([
      [37, 55],
      [38, 55],
      [38, 55],
      [38, 56],
      [37, 55],
    ])
    const object = result.validation?.objects[0]
    expect(object?.label).toBe('Грязный участок')
    expect(object?.issues.map((issue) => issue.code)).toEqual([
      'UNCLOSED_RING',
      'ZERO_LENGTH_SEGMENT',
      'DUPLICATE_VERTEX',
    ])
  })

  it('разбивает длинную линию GeoJSON на части в результате конвертера', async () => {
    const coordinates = Array.from({ length: 501 }, (_, index) => [
      37 + index * 0.0001,
      55 + (index % 2) * 0.0001,
    ])
    const result = await processFile({
      name: 'long.geojson',
      buffer: toBuffer(
        featureCollection({ type: 'LineString', coordinates }, { name: 'Длинная линия' }),
      ),
    })

    const pathIds = Object.keys(result.paths)
    expect(pathIds).toHaveLength(2)
    expect(result.paths[pathIds[0]]?.length).toBe(500)
    expect(result.points[pathIds[0]]?.desc).toBe('Длинная линия (1/2)')
    expect(result.validation?.splitObjectCount).toBe(1)
    expect(result.validation?.overLimitObjectCount).toBe(1)
  })

  it('исключает из загрузки полигон, который нельзя разбить без новых координат', async () => {
    const ring = makeCircleRing(600)
    ring[10] = [...(ring[300] ?? ring[10])]
    const result = await processFile({
      name: 'broken.geojson',
      buffer: toBuffer(
        featureCollection({ type: 'Polygon', coordinates: [ring] }, { name: 'Битый контур' }),
      ),
    })

    expect(result.paths).toEqual({})
    expect(hasUploadableObjects(result)).toBe(false)
    expect(result.validation?.blockedObjectCount).toBe(1)
    expect(result.validation?.objects[0]?.issues.map((issue) => issue.code)).toContain(
      'CANNOT_SPLIT',
    )
  })
})
