import { describe, expect, it } from 'vitest'
import {
  type AreaPolygon,
  collectAreaPolygons,
  drawnAreaM2,
  polygonAreaM2,
  polygonPerimeterM,
  ringAreaM2,
  ringPerimeterM,
  totalAreaM2,
  totalPerimeterM,
} from '@/lib/area_measure/geometry'

const square = (lon: number, lat: number, size: number): number[][] => [
  [lon, lat],
  [lon + size, lat],
  [lon + size, lat + size],
  [lon, lat + size],
  [lon, lat],
]

const ratioClose = (actual: number, expected: number, tolerance = 0.01): void => {
  expect(Math.abs(actual - expected) / expected).toBeLessThan(tolerance)
}

describe('area_measure: геодезическая площадь', () => {
  it('считает площадь кольца на сфере, а не в плоских градусах', () => {
    // Квадрат 1°×1° у экватора: около 12,36 тыс. км².
    const area = ringAreaM2(square(0, 0, 1))
    ratioClose(area, 12_360_000_000)
  })

  it('вычитает отверстия из внешнего контура', () => {
    const polygon: AreaPolygon = {
      outer: square(37, 55, 0.01),
      holes: [square(37.002, 55.002, 0.004)],
    }
    const full = ringAreaM2(square(37, 55, 0.01))
    const hole = ringAreaM2(square(37.002, 55.002, 0.004))
    expect(polygonAreaM2(polygon)).toBeLessThan(full)
    ratioClose(polygonAreaM2(polygon), full - hole)
  })

  it('возвращает ноль для вырожденной области и складывает полигоны', () => {
    expect(
      drawnAreaM2([
        [37, 55],
        [37.001, 55],
      ]),
    ).toBe(0)
    const polygon = { outer: square(37, 55, 0.01), holes: [] }
    ratioClose(totalAreaM2([polygon, polygon]), ringAreaM2(square(37, 55, 0.01)) * 2)
  })
})

describe('area_measure: разбор геометрии редактора', () => {
  const geoObject = (type: string, coordinates: unknown) => ({
    getGeometry: () => ({
      getType: () => type,
      getCoordinates: () => coordinates,
    }),
  })

  it('читает полигоны и замкнутые линейные контуры', () => {
    const polygon = geoObject('Polygon', [square(37, 55, 0.01)])
    const linear = geoObject('LineString', square(37.02, 55, 0.01))
    const polygons = collectAreaPolygons([polygon, linear])
    expect(polygons).toHaveLength(2)
    const expected = ringAreaM2(square(37, 55, 0.01)) + ringAreaM2(square(37.02, 55, 0.01))
    ratioClose(totalAreaM2(polygons), expected)
  })

  it('суммирует площадь соприкасающихся частей объекта с пересечениями', () => {
    // Объект, разрезанный другим объектом на прилегающие части: их общая
    // граница не должна превращать одну часть в отверстие другой.
    const top = [
      [0, 5],
      [10, 5],
      [10, 11],
      [0, 11],
      [0, 5],
    ]
    const bottom = [
      [0, 5],
      [10, 5],
      [10, 0],
      [0, 0],
      [0, 5],
    ]
    const polygon = geoObject('MultiPolygon', [[top], [bottom]])
    const polygons = collectAreaPolygons([polygon])

    expect(polygons).toHaveLength(2)
    ratioClose(totalAreaM2(polygons), ringAreaM2(top) + ringAreaM2(bottom), 0.0001)
  })

  it('вычитает отверстие, касающееся внешнего контура в нескольких точках', () => {
    const outer = square(0, 0, 10)
    const hole = [
      [2, 10],
      [6, 10],
      [6, 6],
      [2, 6],
      [2, 10],
    ]
    const polygon = geoObject('Polygon', [outer, hole])
    const polygons = collectAreaPolygons([polygon])

    expect(polygons).toHaveLength(1)
    expect(polygons[0].holes).toHaveLength(1)
    ratioClose(totalAreaM2(polygons), ringAreaM2(outer) - ringAreaM2(hole), 0.0001)
  })

  it('обходит части объекта и собирает кольца из отрезков', () => {
    const partA = geoObject('LineString', [
      [37, 55],
      [37.01, 55],
    ])
    const partB = geoObject('LineString', [
      [37.01, 55],
      [37.01, 55.01],
      [37, 55.01],
      [37, 55],
    ])
    const root = {
      getSlaves: () => [{ getGeoObjects: () => [partA, partB] }],
    }
    const polygons = collectAreaPolygons([root])
    expect(polygons).toHaveLength(1)
    ratioClose(totalAreaM2(polygons), ringAreaM2(square(37, 55, 0.01)))
  })
})

describe('area_measure: периметр', () => {
  it('считает длину кольца на сфере в метрах', () => {
    // Квадрат 1°×1° у экватора: примерно 4 × 111,2 км.
    const perimeter = ringPerimeterM(square(0, 0, 1))
    ratioClose(perimeter, 444_780)
  })

  it('складывает внешний контур и границы отверстий', () => {
    const outer = square(37, 55, 0.01)
    const hole = square(37.002, 55.002, 0.004)
    const polygon: AreaPolygon = { outer, holes: [hole] }
    const expected = ringPerimeterM(outer) + ringPerimeterM(hole)
    expect(polygonPerimeterM(polygon)).toBeCloseTo(expected, 5)
    ratioClose(totalPerimeterM([polygon, polygon]), expected * 2)
  })

  it('возвращает ноль для вырожденного кольца', () => {
    expect(ringPerimeterM([[37, 55]])).toBe(0)
    expect(polygonPerimeterM({ outer: [[37, 55]], holes: [] })).toBe(0)
  })
})
