// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LayerGeometry, LocalLayer } from '@/lib/layers/model'
import { LayersVectorLayer } from '@/lib/layers/render/adapter'

type FakeObject = { coords: unknown; properties: unknown; options: unknown }

const createFakeYmaps = () => {
  const created = { placemark: 0, polyline: 0, polygon: 0 }
  class FakePlacemark implements FakeObject {
    constructor(
      public coords: unknown,
      public properties: unknown,
      public options: unknown,
    ) {
      created.placemark += 1
    }
  }
  class FakePolyline implements FakeObject {
    constructor(
      public coords: unknown,
      public properties: unknown,
      public options: unknown,
    ) {
      created.polyline += 1
    }
  }
  class FakePolygon implements FakeObject {
    constructor(
      public coords: unknown,
      public properties: unknown,
      public options: unknown,
    ) {
      created.polygon += 1
    }
  }
  class FakeCollection {
    public objects: unknown[] = []
    constructor(
      public properties?: unknown,
      public options?: unknown,
    ) {}
    add(object: unknown): void {
      this.objects.push(object)
    }
    remove(object: unknown): void {
      this.objects = this.objects.filter((item) => item !== object)
    }
    removeAll(): void {
      this.objects = []
    }
  }
  return {
    ymaps: {
      Placemark: FakePlacemark,
      Polyline: FakePolyline,
      Polygon: FakePolygon,
      GeoObjectCollection: FakeCollection,
    },
    created,
  }
}

const createFakeMap = () => {
  const added: unknown[] = []
  const removed: unknown[] = []
  return {
    added,
    removed,
    map: {
      getCenter: () => [37.5, 55.7] as [number, number],
      getZoom: () => 10,
      events: { add: () => {}, remove: () => {} },
      geoObjects: {
        add: (object: unknown) => {
          added.push(object)
        },
        remove: (object: unknown) => {
          removed.push(object)
        },
      },
    },
  }
}

const layer: LocalLayer = {
  id: 'local-1',
  kind: 'local',
  name: 'Слой',
  visible: true,
  opacity: 1,
  style: { color: '#1e88e5', strokeWidth: 2, fillOpacity: 0.2 },
  sourceFileName: 'file.geojson',
  featureCount: 2,
  createdAt: 1,
}

const geometry: LayerGeometry = {
  points: [{ id: 'p1', coords: [37.5, 55.7] }],
  paths: [
    {
      id: 'l1',
      coords: [
        [37.5, 55.7],
        [37.6, 55.8],
      ],
      closed: false,
    },
  ],
}

describe('LayersVectorLayer', () => {
  beforeEach(() => {
    const fake = createFakeYmaps()
    vi.stubGlobal('ymaps', fake.ymaps)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('добавляет коллекцию с объектами локального слоя на карту', () => {
    const fakeMap = createFakeMap()
    const adapter = new LayersVectorLayer(() => fakeMap.map)
    adapter.render({ revision: 1, layers: [{ layer, geometry }] })

    expect(fakeMap.added).toHaveLength(1)
    const collection = fakeMap.added[0] as { objects: unknown[] }
    expect(collection.objects).toHaveLength(2)
    adapter.destroy()
    expect(fakeMap.removed).toHaveLength(1)
  })

  it('переиспользует объекты при неизменном слое и пересоздаёт при смене стиля', () => {
    const fakeMap = createFakeMap()
    const adapter = new LayersVectorLayer(() => fakeMap.map)
    adapter.render({ revision: 1, layers: [{ layer, geometry }] })
    const collection = fakeMap.added[0] as { objects: FakeObject[] }
    const firstPoint = collection.objects[0]
    const firstLine = collection.objects[1]

    adapter.render({ revision: 2, layers: [{ layer, geometry }] })
    expect(collection.objects[0]).toBe(firstPoint)
    expect(collection.objects[1]).toBe(firstLine)
    expect(fakeMap.added).toHaveLength(1)

    adapter.render({
      revision: 3,
      layers: [{ layer: { ...layer, style: { ...layer.style, color: '#ff0000' } }, geometry }],
    })
    expect(collection.objects[0]).not.toBe(firstPoint)
    expect(collection.objects[1]).not.toBe(firstLine)
    adapter.destroy()
  })

  it('скрывает и удаляет коллекцию при выключенном или удалённом слое', () => {
    const fakeMap = createFakeMap()
    const adapter = new LayersVectorLayer(() => fakeMap.map)
    adapter.render({ revision: 1, layers: [{ layer, geometry }] })
    adapter.render({
      revision: 2,
      layers: [{ layer: { ...layer, visible: false }, geometry }],
    })
    expect(fakeMap.removed).toHaveLength(1)

    adapter.render({ revision: 3, layers: [] })
    expect(fakeMap.added).toHaveLength(1)
    adapter.destroy()
  })

  it('переезжает на новый экземпляр карты', () => {
    const first = createFakeMap()
    const second = createFakeMap()
    let activeMap = first.map
    const adapter = new LayersVectorLayer(() => activeMap)
    adapter.render({ revision: 1, layers: [{ layer, geometry }] })
    expect(first.added).toHaveLength(1)

    activeMap = second.map
    adapter.syncMap()
    expect(first.removed).toHaveLength(1)
    expect(second.added).toHaveLength(1)
    adapter.destroy()
  })

  it('не падает без ymaps', () => {
    vi.stubGlobal('ymaps', undefined)
    const fakeMap = createFakeMap()
    const adapter = new LayersVectorLayer(() => fakeMap.map)
    expect(() => adapter.render({ revision: 1, layers: [{ layer, geometry }] })).not.toThrow()
    adapter.destroy()
  })
})
