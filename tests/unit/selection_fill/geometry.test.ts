import { describe, expect, it, vi } from 'vitest'
import {
  buildFillPolygons,
  collectClosedRings,
  hasLineGeometry,
  isClosedRing,
  readCollectionItems,
  readSlaveObjectsByRole,
  uniqueClosedRings,
} from '@/lib/selection_fill'

const square = (left: number, bottom: number, size: number): number[][] => [
  [left, bottom],
  [left + size, bottom],
  [left + size, bottom + size],
  [left, bottom + size],
  [left, bottom],
]

const geometry = (type: string, coordinates: unknown) => ({
  getType: () => type,
  getCoordinates: () => coordinates,
})

const linkedSlider = (objects: unknown[]) => ({
  forEach: (callback: (relation: unknown) => void) => {
    for (const object of objects) {
      callback({ getCurrentGeoObjects: () => ({ get: () => [object] }) })
    }
  },
})

const makeObject = (options: { category?: string; geometry?: unknown; slaves?: unknown }) => ({
  getCategoryId: () => options.category ?? 'vegetation',
  getGeometry: () => options.geometry ?? null,
  getSlaves: () => options.slaves ?? null,
})

describe('selection fill geometry', () => {
  it('считает замкнутым только кольцо с совпадающими концами', () => {
    expect(isClosedRing(square(0, 0, 1))).toBe(true)
    expect(
      isClosedRing([
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]),
    ).toBe(false)
    expect(
      isClosedRing([
        [0, 0],
        [1, 0],
        [0, 0],
      ]),
    ).toBe(false)
  })

  it('убирает дубли и открытые линии', () => {
    const ring = square(0, 0, 1)
    const open = ring.slice(0, -1)

    expect(uniqueClosedRings([ring, ring.slice(), open])).toEqual([ring])
  })

  it('раскладывает отверстие внутрь внешнего кольца', () => {
    const outer = square(0, 0, 10)
    const hole = square(2, 2, 4)
    const polygons = buildFillPolygons([outer, hole])

    expect(polygons).toEqual([{ outer, holes: [hole] }])
  })

  it('не считает соседние части объекта отверстиями друг друга', () => {
    // Части одного объекта, разрезанного другим объектом: они касаются по
    // общей границе, но не вложены. Первая вершина меньшей части лежит на
    // нижней границе большей — раньше она принималась за точку внутри неё.
    const big = square(0, 0, 10)
    const small = [
      [2, 0],
      [4, 0],
      [4, -2],
      [2, -2],
      [2, 0],
    ]
    const polygons = buildFillPolygons([big, small])

    expect(polygons).toHaveLength(2)
    expect(polygons.every((polygon) => polygon.holes.length === 0)).toBe(true)
  })

  it('вычитает отверстие, которое касается границы внешнего контура', () => {
    const outer = square(0, 0, 10)
    const hole = [
      [2, 10],
      [6, 10],
      [6, 6],
      [2, 6],
      [2, 10],
    ]
    const polygons = buildFillPolygons([outer, hole])

    expect(polygons).toEqual([{ outer, holes: [hole] }])
  })

  it('делает остров внутри отверстия отдельным внешним контуром', () => {
    const outer = square(0, 0, 20)
    const hole = square(2, 2, 16)
    const island = square(5, 5, 6)
    const islandHole = square(6, 6, 2)
    const polygons = buildFillPolygons([outer, hole, island, islandHole])

    expect(polygons).toHaveLength(2)
    expect(polygons.find((polygon) => polygon.outer === outer)?.holes).toEqual([hole])
    expect(polygons.find((polygon) => polygon.outer === island)?.holes).toEqual([islandHole])
  })

  it('заливает все замкнутые части объекта и пропускает открытые', () => {
    const closed = square(0, 0, 2)
    const open = [
      [10, 10],
      [11, 10],
      [11, 11],
    ]
    const root = makeObject({
      category: 'vegetation',
      slaves: linkedSlider([
        makeObject({ geometry: geometry('LineString', closed) }),
        makeObject({ geometry: geometry('LineString', open) }),
      ]),
    })
    const onNode = vi.fn()

    expect(collectClosedRings([root], { onNode })).toEqual([closed])
    expect(onNode).toHaveBeenCalledWith(root)
  })

  it('собирает замкнутый контур из нескольких открытых линейных частей', () => {
    const parts = [
      [
        [0, 0],
        [5, 0],
        [10, 0],
      ],
      [
        [10, 0],
        [10, 5],
        [10, 10],
      ],
      [
        [10, 10],
        [5, 10],
        [0, 10],
      ],
      [
        [0, 10],
        [0, 5],
        [0, 0],
      ],
    ]
    const root = makeObject({
      category: 'vegetation_fc',
      slaves: linkedSlider(
        parts.map((part) => makeObject({ geometry: geometry('LineString', part) })),
      ),
    })

    expect(collectClosedRings([root])).toEqual([
      [
        [0, 0],
        [5, 0],
        [10, 0],
        [10, 5],
        [10, 10],
        [5, 10],
        [0, 10],
        [0, 5],
        [0, 0],
      ],
    ])
  })

  it('не ломает сборку контура повторяющимися линейными частями', () => {
    const partA = [
      [0, 0],
      [10, 0],
    ]
    const partB = [
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ]
    const root = makeObject({
      category: 'vegetation_fc',
      slaves: linkedSlider([
        makeObject({ geometry: geometry('LineString', partA) }),
        makeObject({ geometry: geometry('LineString', partA) }),
        makeObject({ geometry: geometry('LineString', partB) }),
      ]),
    })

    expect(collectClosedRings([root])).toEqual([
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ],
    ])
  })

  it('не замыкает открытую цепочку линейных частей', () => {
    const root = makeObject({
      category: 'vegetation_fc',
      slaves: linkedSlider([
        makeObject({
          geometry: geometry('LineString', [
            [0, 0],
            [5, 0],
            [10, 0],
          ]),
        }),
        makeObject({
          geometry: geometry('LineString', [
            [10, 0],
            [10, 5],
            [10, 10],
          ]),
        }),
        makeObject({
          geometry: geometry('LineString', [
            [10, 10],
            [5, 10],
            [0, 10],
          ]),
        }),
      ]),
    })

    expect(collectClosedRings([root])).toEqual([])
  })

  it('поддерживает MultiLineString и не трогает полигоны', () => {
    const closed = square(0, 0, 2)
    const root = makeObject({
      category: 'hydro',
      geometry: geometry('MultiLineString', [closed]),
    })
    const polygonRoot = makeObject({
      category: 'hydro',
      geometry: geometry('Polygon', [square(0, 0, 2)]),
    })

    expect(collectClosedRings([root])).toEqual([closed])
    expect(collectClosedRings([polygonRoot])).toEqual([])
  })

  it('читает коллекцию geoObject из прямой и вложенной формы', () => {
    const first = { id: 'first' }
    const second = { id: 'second' }

    expect(readCollectionItems({ get: () => [first, second] })).toEqual([first, second])
    expect(readCollectionItems({ getCurrentGeoObjects: () => ({ get: () => [first] }) })).toEqual([
      first,
    ])
    expect(readCollectionItems({ getGeoObjects: () => ({ get: () => [second] }) })).toEqual([
      second,
    ])
  })

  it('достаёт контуры объекта по роли и отличает пустой контур от загруженного', () => {
    const contour = { id: 'contour' }
    const root = {
      getSlavesByRole: (role: string) =>
        role === 'contour' ? { getCurrentGeoObjects: () => ({ get: () => [contour] }) } : null,
    }
    const empty = makeObject({ category: 'vegetation_fc' })
    const loaded = makeObject({
      category: 'vegetation_fc',
      geometry: geometry('LineString', square(0, 0, 2)),
    })

    expect(readSlaveObjectsByRole(root, 'contour')).toEqual([contour])
    expect(readSlaveObjectsByRole(root, 'other')).toEqual([])
    expect(hasLineGeometry(empty)).toBe(false)
    expect(hasLineGeometry(loaded)).toBe(true)
  })
})
