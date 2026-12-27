import { describe, expect, it } from 'vitest'
import {
  clipboardShape,
  duplicateIndexObjects,
  firstCoordinate,
  geometryToParts,
  inferGeometryType,
  metersToGeoDelta,
  partsToGeometryCoordinates,
  pasteClipboardIntoIndex,
  restoreIndexObjects,
  shiftClipboard,
  shiftCoordinatesByMeters,
  shiftIndexObjects,
  snapshotIndexObjects,
  translateByDelta,
} from '@/lib/geometry_clipboard/geometry'
import {
  cloneClipboard,
  GEOMETRY_CLIPBOARD_VERSION,
  type GeometryClipboard,
} from '@/lib/geometry_clipboard/types'
import type { NmapIndex } from '@/lib/nmap_index'

const LINE: number[][] = [
  [37.5, 55.7],
  [37.51, 55.71],
]

const RING: number[][] = [
  [37.5, 55.7],
  [37.51, 55.7],
  [37.51, 55.71],
  [37.5, 55.7],
]

const clipboardFrom = (coordinates: number[][]): GeometryClipboard => ({
  version: GEOMETRY_CLIPBOARD_VERSION,
  copiedAt: 100,
  parts: [{ coordinates, name: null }],
})

describe('geometry_clipboard/geometry', () => {
  it('переводит метры в градусы с поправкой на широту', () => {
    const [dLon, dLat] = metersToGeoDelta(60, { dx: 1000, dy: 1113.2 })
    expect(dLat).toBeCloseTo(0.01, 5)
    expect(dLon).toBeCloseTo(0.02, 2)
  })

  it('находит первую точку любой вложенности', () => {
    expect(firstCoordinate([[[37.5, 55.7]], [[37.6, 55.8]]])).toEqual([37.5, 55.7])
    expect(firstCoordinate([])).toBeNull()
  })

  it('переносит точки, линии, полигоны и круг', () => {
    const point = translateByDelta([37.5, 55.7], [0.1, 0.2]) as [number, number]
    expect(point[0]).toBeCloseTo(37.6)
    expect(point[1]).toBeCloseTo(55.9)

    const line = translateByDelta(LINE, [0.1, 0.2]) as number[][]
    expect(line[0][0]).toBeCloseTo(37.6)
    expect(line[0][1]).toBeCloseTo(55.9)
    expect(line[1][0]).toBeCloseTo(37.61)
    expect(line[1][1]).toBeCloseTo(55.91)

    const polygon = translateByDelta([[RING]], [0.1, 0.2]) as number[][][][]
    expect(polygon[0][0][0][0]).toBeCloseTo(37.6)
    expect(polygon[0][0][2][1]).toBeCloseTo(55.91)

    const circle = translateByDelta([[37.5, 55.7], 100], [0.1, 0.2], 'Circle') as [
      [number, number],
      number,
    ]
    expect(circle[0][0]).toBeCloseTo(37.6)
    expect(circle[0][1]).toBeCloseTo(55.9)
    expect(circle[1]).toBe(100)
  })

  it('сдвигает геометрию на метры', () => {
    const shifted = shiftCoordinatesByMeters(LINE, { dx: 1000, dy: 0 }, 'LineString')
    expect(shifted).toEqual(translateByDelta(LINE, metersToGeoDelta(55.7, { dx: 1000, dy: 0 })))
  })

  it('разбирает типы геометрии и угадывает тип без подсказки', () => {
    expect(inferGeometryType([37.5, 55.7])).toBe('Point')
    expect(inferGeometryType(LINE)).toBe('LineString')
    expect(inferGeometryType([RING])).toBe('Polygon')
    expect(inferGeometryType([[RING]])).toBe('MultiPolygon')
    expect(inferGeometryType('мусор')).toBeNull()
    expect(geometryToParts('Circle', [[37.5, 55.7], 100])).toBeNull()
  })

  it('переводит геометрию в части буфера и обратно', () => {
    expect(geometryToParts('Point', [37.5, 55.7])).toEqual([
      { coordinates: [[37.5, 55.7]], name: null },
    ])
    expect(geometryToParts(null, LINE)).toEqual([{ coordinates: LINE, name: null }])
    expect(geometryToParts('Polygon', [RING])).toEqual([{ coordinates: RING, name: null }])

    expect(
      partsToGeometryCoordinates('Point', [{ coordinates: [[37.5, 55.7]], name: null }]),
    ).toEqual([37.5, 55.7])
    expect(partsToGeometryCoordinates('LineString', [{ coordinates: LINE, name: null }])).toEqual(
      LINE,
    )
    // Незамкнутое кольцо полигона замыкается при вставке
    const open = [
      [37.5, 55.7],
      [37.51, 55.7],
      [37.51, 55.71],
    ]
    expect(partsToGeometryCoordinates('Polygon', [{ coordinates: open, name: null }])).toEqual([
      [...open, open[0]],
    ])
  })

  it('сдвигает буфер общим вектором, не меняя исходник', () => {
    const clipboard = clipboardFrom(LINE)
    const shifted = shiftClipboard(clipboard, { dx: 0, dy: 1000 })
    expect(shifted.parts[0].coordinates[0][1]).toBeGreaterThan(LINE[0][1])
    expect(clipboard.parts[0].coordinates).toEqual(LINE)
    expect(cloneClipboard(clipboard)).toEqual(clipboard)
  })

  it('описывает форму буфера', () => {
    expect(clipboardShape(null)).toBeNull()
    expect(clipboardShape(clipboardFrom([[37.5, 55.7]]))?.kind).toBe('point')
    expect(clipboardShape(clipboardFrom(LINE))?.kind).toBe('line')
    expect(clipboardShape(clipboardFrom(RING))?.kind).toBe('polygon')
    expect(
      clipboardShape({
        version: GEOMETRY_CLIPBOARD_VERSION,
        copiedAt: 1,
        parts: [
          { coordinates: LINE, name: null },
          { coordinates: LINE, name: null },
        ],
      })?.kind,
    ).toBe('parts')
  })

  it('сдвигает объекты index.json, не трогая чужие и сохраняя id', () => {
    const index: NmapIndex = {
      paths: {
        'own-path': LINE,
        foreign: LINE,
      },
      points: {
        'own-path': { coords: [37.5, 55.7], desc: 'Свой' },
        'own-point': { coords: [37.5, 55.7], desc: 'Точка' },
        foreign: { coords: [37.5, 55.7], desc: 'Чужой' },
      },
    }
    const result = shiftIndexObjects(index, ['own-path', 'own-point', 'missing'], {
      dx: 0,
      dy: 1000,
    })

    expect(result.shiftedIds).toEqual(['own-path', 'own-point'])
    expect(result.missingIds).toEqual(['missing'])
    expect(result.index.paths?.foreign).toEqual(LINE)
    expect(result.index.points?.foreign?.coords).toEqual([37.5, 55.7])
    expect(result.index.paths?.['own-path']?.[0][1]).toBeGreaterThan(55.7)
    expect(result.index.points?.['own-path']?.coords[1]).toBeGreaterThan(55.7)
    expect(result.index.points?.['own-point']?.coords[1]).toBeGreaterThan(55.7)
    // Исходный индекс не мутирован
    expect(index.paths?.['own-path']).toEqual(LINE)
  })

  it('дублирует объекты с новыми уникальными id и сдвигом', () => {
    const index: NmapIndex = {
      paths: { 'own-path': LINE },
      points: { 'own-path': { coords: [37.5, 55.7], desc: 'Свой' } },
    }
    let counter = 0
    const result = duplicateIndexObjects(index, ['own-path'], {
      shift: { dx: 0, dy: 0 },
      newId: () => {
        counter += 1
        return counter === 1 ? 'own-path' : `dup-${counter}`
      },
    })

    expect(result.addedIds).toEqual(['dup-2'])
    expect(result.index.paths?.['dup-2']).toEqual(LINE)
    expect(result.index.points?.['dup-2']?.coords).toEqual([37.5, 55.7])
    expect(result.index.paths?.['own-path']).toEqual(LINE)
  })

  it('вставляет буфер в index.json с новыми id', () => {
    const index: NmapIndex = {
      paths: { foreign: LINE },
      points: { foreign: { coords: [37.5, 55.7], desc: 'Чужой' } },
    }
    let counter = 0
    const result = pasteClipboardIntoIndex(index, clipboardFrom(RING), {
      newId: () => {
        counter += 1
        return counter === 1 ? 'foreign' : `paste-${counter}`
      },
    })

    expect(result.addedIds).toEqual(['paste-2'])
    expect(result.index.paths?.['paste-2']).toEqual(RING)
    expect(result.index.points?.['paste-2']?.desc).toBe('')
    expect(result.index.paths?.foreign).toEqual(LINE)
  })

  it('снимает и восстанавливает только затронутые объекты', () => {
    const index: NmapIndex = {
      paths: { 'own-path': LINE },
      points: {
        'own-path': { coords: [37.5, 55.7], desc: 'Свой' },
        foreign: { coords: [37.5, 55.7], desc: 'Чужой' },
      },
    }
    const snapshot = snapshotIndexObjects(index, ['own-path'])
    const shifted = shiftIndexObjects(index, ['own-path'], { dx: 0, dy: 1000 }).index
    const restored = restoreIndexObjects(shifted, snapshot)

    expect(restored.restoredCount).toBe(1)
    expect(restored.index.paths?.['own-path']).toEqual(LINE)
    expect(restored.index.points?.['own-path']).toEqual(index.points?.['own-path'])
    expect(restored.index.points?.foreign).toEqual(index.points?.foreign)
  })
})
