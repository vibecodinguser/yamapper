import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createSelectionFillController,
  type SelectionFillSettings,
  selectionFillRgba,
} from '@/lib/selection_fill'

const square = (left: number, bottom: number, size: number): number[][] => [
  [left, bottom],
  [left + size, bottom],
  [left + size, bottom + size],
  [left, bottom + size],
  [left, bottom],
]

type CreatedPolygon = {
  coordinates: number[][][]
  options: Record<string, unknown>
}

const createYmapsMock = () => {
  const created: CreatedPolygon[] = []
  const Polygon = function (
    this: unknown,
    coordinates: number[][][],
    _properties: unknown,
    options: Record<string, unknown>,
  ) {
    const object = { coordinates, options }
    created.push(object)
    return object
  }
  return { created, ymaps: { Polygon } }
}

const createMapMock = () => {
  const objects: unknown[] = []
  const map = {
    geoObjects: {
      add: (object: unknown) => {
        objects.push(object)
      },
      remove: (object: unknown) => {
        const index = objects.indexOf(object)
        if (index >= 0) objects.splice(index, 1)
      },
    },
  }
  return { map, objects }
}

const createGeometry = (type: string, getCoordinates: () => unknown) => {
  const listeners = new Map<string, Set<() => void>>()
  return {
    getType: () => type,
    getCoordinates,
    on: (event: string, handler: () => void) => {
      const handlers = listeners.get(event) ?? new Set()
      handlers.add(handler)
      listeners.set(event, handlers)
    },
    un: (event: string, handler: () => void) => {
      listeners.get(event)?.delete(handler)
    },
    emit: (event: string) => {
      for (const handler of listeners.get(event) ?? []) handler()
    },
    listenerCount: (event: string) => listeners.get(event)?.size ?? 0,
  }
}

const linkedSlider = (objects: unknown[]) => ({
  forEach: (callback: (relation: unknown) => void) => {
    for (const object of objects) {
      callback({ getCurrentGeoObjects: () => ({ get: () => [object] }) })
    }
  },
})

const makeGeoObject = (options: {
  category: string
  id?: string | number
  geometry?: unknown
  slaves?: unknown
  contourRoleId?: string
  contours?: unknown[]
}) => ({
  getId: () => options.id ?? 'object',
  getCategoryId: () => options.category,
  getGeometry: () => options.geometry ?? null,
  getSlaves: () => options.slaves ?? null,
  ...(options.contours
    ? {
        getSlavesByRole: (role: string) =>
          role === (options.contourRoleId ?? 'contour')
            ? { getCurrentGeoObjects: () => ({ get: () => options.contours }) }
            : null,
      }
    : {}),
})

const makeActivity = (activity: {
  geoObject: unknown
  map: unknown
  elementCategoryId?: string
  contourRoleId?: string
  elements?: unknown
  updateView?: (...args: unknown[]) => unknown
  props?: Record<string, unknown>
}) => {
  let attrs: Record<string, unknown> = {
    geoObject: activity.geoObject,
    map: activity.map,
    ...(activity.elementCategoryId ? { elementCategoryId: activity.elementCategoryId } : {}),
    ...(activity.contourRoleId ? { contourRoleId: activity.contourRoleId } : {}),
    ...(activity.elements ? { elements: activity.elements } : {}),
  }
  const instance = {
    onViewAttrsRequest: () => attrs,
    params: {
      geoObject: activity.geoObject,
      ...(activity.contourRoleId ? { contourRoleId: activity.contourRoleId } : {}),
    },
    updateView: activity.updateView ?? ((..._args: unknown[]) => 'updated'),
    ...activity.props,
  }
  return {
    instance,
    setAttrs: (next: Record<string, unknown>) => {
      attrs = next
    },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('SelectionFillController', () => {
  it('заливает замкнутый объект выбранной категории полупрозрачным полигоном', () => {
    const { ymaps, created } = createYmapsMock()
    const { map, objects } = createMapMock()
    const ring = square(0, 0, 2)
    const geoObject = makeGeoObject({
      category: 'vegetation',
      geometry: createGeometry('LineString', () => ring),
    })
    const { instance } = makeActivity({ geoObject, map })
    const controller = createSelectionFillController({ getYmaps: () => ymaps })

    expect(controller.attachActivity(instance)).toBe(true)
    expect(objects).toHaveLength(1)
    expect(created[0].coordinates).toEqual([ring])
    expect(created[0].options).toMatchObject({
      fill: true,
      fillColor: selectionFillRgba('#2e9d4f'),
      fillOpacity: 1,
      stroke: false,
      interactive: false,
    })
  })

  it('игнорирует чужие категории и открытые линии', () => {
    const { ymaps, created } = createYmapsMock()
    const { map, objects } = createMapMock()
    const controller = createSelectionFillController({ getYmaps: () => ymaps })

    const foreign = makeActivity({
      geoObject: makeGeoObject({
        category: 'rd_el',
        geometry: createGeometry('LineString', () => square(0, 0, 1)),
      }),
      map,
    })
    expect(controller.attachActivity(foreign.instance)).toBe(false)

    const open = makeActivity({
      geoObject: makeGeoObject({
        category: 'hydro_ln_el',
        geometry: createGeometry('LineString', () => [
          [0, 0],
          [1, 0],
          [1, 1],
        ]),
      }),
      map,
    })
    expect(controller.attachActivity(open.instance)).toBe(true)
    expect(created).toHaveLength(0)
    expect(objects).toHaveLength(0)
  })

  it('передаёт отверстия отдельными кольцами полигона', () => {
    const { ymaps, created } = createYmapsMock()
    const { map } = createMapMock()
    const outer = square(0, 0, 10)
    const hole = square(2, 2, 4)
    const geoObject = makeGeoObject({
      category: 'hydro',
      slaves: linkedSlider([
        makeGeoObject({
          category: 'hydro_fc_el',
          geometry: createGeometry('LineString', () => outer),
        }),
        makeGeoObject({
          category: 'hydro_fc_el',
          geometry: createGeometry('LineString', () => hole),
        }),
      ]),
    })
    const controller = createSelectionFillController({ getYmaps: () => ymaps })

    controller.attachActivity(makeActivity({ geoObject, map }).instance)

    expect(created).toHaveLength(1)
    expect(created[0].coordinates).toEqual([outer, hole])
  })

  it('догружает контуры объекта, которые редактор отдал без геометрии', async () => {
    const { ymaps, created } = createYmapsMock()
    const { map, objects } = createMapMock()
    const outer = square(0, 0, 10)
    const hole = square(2, 2, 4)
    const outerContourId = 120112715
    const holeContourId = 120112716
    const minimalOuter = makeGeoObject({
      id: outerContourId,
      category: 'vegetation_fc',
    })
    const minimalHole = makeGeoObject({
      id: holeContourId,
      category: 'vegetation_fc',
    })
    const root = makeGeoObject({
      category: 'vegetation',
      contourRoleId: 'contour',
      contours: [minimalOuter, minimalHole],
    })
    const loaded: Record<number, unknown> = {
      [outerContourId]: makeGeoObject({
        id: outerContourId,
        category: 'vegetation_fc',
        geometry: createGeometry('LineString', () => outer),
      }),
      [holeContourId]: makeGeoObject({
        id: holeContourId,
        category: 'vegetation_fc',
        geometry: createGeometry('LineString', () => hole),
      }),
    }
    const service = {
      getGeoObject: vi.fn(({ id }: { id: number }) => Promise.resolve(loaded[id])),
    }
    const controller = createSelectionFillController({ getYmaps: () => ymaps })

    controller.attachActivity(
      makeActivity({
        geoObject: root,
        map,
        contourRoleId: 'contour',
        props: { $ri: service },
      }).instance,
    )

    expect(created).toHaveLength(0)
    await vi.waitFor(() => {
      expect(created).toHaveLength(1)
    })
    expect(service.getGeoObject).toHaveBeenCalledTimes(2)
    expect(created[0].coordinates).toEqual([outer, hole])
    expect(objects).toHaveLength(1)
  })

  it('меняет цвет на лету и убирает слой при выключении', () => {
    const { ymaps, created } = createYmapsMock()
    const { map, objects } = createMapMock()
    const geoObject = makeGeoObject({
      category: 'ad_fc',
      geometry: createGeometry('LineString', () => square(0, 0, 1)),
    })
    const controller = createSelectionFillController({ getYmaps: () => ymaps })
    controller.attachActivity(makeActivity({ geoObject, map }).instance)

    const nextSettings: SelectionFillSettings = {
      enabled: true,
      color: '#112233',
    }
    controller.setSettings(nextSettings)
    expect(created.at(-1)?.options.fillColor).toBe(selectionFillRgba('#112233'))
    expect(objects).toHaveLength(1)

    controller.setSettings({ ...nextSettings, enabled: false })
    expect(objects).toHaveLength(0)
    controller.setSettings(nextSettings)
    expect(objects).toHaveLength(1)
  })

  it('перерисовывает заливку после изменения геометрии и updateView', async () => {
    const { ymaps, created } = createYmapsMock()
    const { map, objects } = createMapMock()
    let currentRing = square(0, 0, 1)
    const geometry = createGeometry('LineString', () => currentRing)
    const geoObject = makeGeoObject({ category: 'relief_fc', geometry })
    const { instance } = makeActivity({
      geoObject,
      map,
      updateView: () => 'redrawn',
    })
    const controller = createSelectionFillController({ getYmaps: () => ymaps })
    controller.attachActivity(instance)
    expect(geometry.listenerCount('change')).toBe(1)

    currentRing = square(0, 0, 2)
    expect(instance.updateView()).toBe('redrawn')
    await vi.waitFor(() => {
      expect(created.at(-1)?.coordinates).toEqual([currentRing])
    })
    expect(objects).toHaveLength(1)

    const newerRing = square(0, 0, 3)
    currentRing = newerRing
    geometry.emit('change')
    await vi.waitFor(() => {
      expect(created.at(-1)?.coordinates).toEqual([newerRing])
    })
  })

  it('снимает полигоны и слушатели при остановке активности и контроллера', () => {
    const { ymaps } = createYmapsMock()
    const { map, objects } = createMapMock()
    const geometry = createGeometry('LineString', () => square(0, 0, 1))
    const geoObject = makeGeoObject({ category: 'vegetation_el', geometry })
    const { instance } = makeActivity({ geoObject, map })
    const controller = createSelectionFillController({ getYmaps: () => ymaps })
    controller.attachActivity(instance)
    expect(objects).toHaveLength(1)

    controller.detachActivity(instance)
    expect(objects).toHaveLength(0)
    expect(geometry.listenerCount('change')).toBe(0)

    controller.attachActivity(instance)
    expect(objects).toHaveLength(1)
    controller.stop()
    expect(objects).toHaveLength(0)
    expect(geometry.listenerCount('change')).toBe(0)
  })

  it('заливает контур растительности, собранный из открытых частей', () => {
    const { ymaps, created } = createYmapsMock()
    const { map, objects } = createMapMock()
    const ring = square(0, 0, 4)
    const parts = ring.slice(0, -1).map((point, index, points) => {
      const next = points[(index + 1) % points.length]
      return [point, next]
    })
    const elements = {
      get: () =>
        parts.map((coordinates) =>
          makeGeoObject({
            category: 'vegetation_el',
            geometry: createGeometry('LineString', () => coordinates),
          }),
        ),
    }
    const geoObject = makeGeoObject({ category: 'vegetation_fc' })
    const activity = makeActivity({
      geoObject,
      map,
      elementCategoryId: 'vegetation_el',
      elements,
    })
    const controller = createSelectionFillController({ getYmaps: () => ymaps })

    controller.attachActivity(activity.instance)

    expect(created).toHaveLength(1)
    expect(created[0].coordinates).toEqual([ring])
    expect(objects).toHaveLength(1)
  })

  it('понимает обёртку карты с getYMap', () => {
    const { ymaps } = createYmapsMock()
    const { map, objects } = createMapMock()
    const wrapper = { getYMap: () => map }
    const geoObject = makeGeoObject({
      category: 'hydro_fc',
      geometry: createGeometry('LineString', () => square(0, 0, 1)),
    })
    const controller = createSelectionFillController({ getYmaps: () => ymaps })

    controller.attachActivity(makeActivity({ geoObject, map: wrapper }).instance)

    expect(objects).toHaveLength(1)
  })
})
