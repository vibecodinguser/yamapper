/**
 * Адаптер ymaps для временных локальных слоёв.
 *
 * Живёт в MAIN-мире. Каждый локальный слой получает собственную коллекцию,
 * поэтому изменение видимости или удаление одного слоя не пересобирает
 * остальные. Объекты внутри коллекции переиспользуются по отпечатку, как в
 * слое заметок.
 */

import type { LayersRenderSnapshot } from '@/lib/layers/protocol'
import type { YmapsMapLike } from '@/lib/nmaps/map_discovery'
import { buildLayerRenderObjects, type LayerRenderObject } from './objects'

type YmapsCollection = {
  add: (object: unknown) => void
  remove: (object: unknown) => void
  removeAll?: () => void
}

type GeoObjectsLike = {
  add: (object: unknown) => void
  remove: (object: unknown) => void
}

type YmapsConstructor = new (...args: unknown[]) => unknown

type YmapsNamespace = {
  Placemark: YmapsConstructor
  Polyline: YmapsConstructor
  Polygon: YmapsConstructor
  GeoObjectCollection: new (
    properties?: Record<string, unknown>,
    options?: Record<string, unknown>,
  ) => YmapsCollection
}

type LayerMap = YmapsMapLike & { geoObjects?: GeoObjectsLike | null }

type LayerCollection = {
  collection: YmapsCollection
  objects: Map<string, { object: unknown; signature: string }>
}

const getYmaps = (): YmapsNamespace | null => {
  const candidate = (globalThis as unknown as Record<string, unknown>).ymaps as
    | Partial<YmapsNamespace>
    | undefined
  if (!candidate?.Placemark || !candidate.Polyline || !candidate.Polygon) return null
  if (!candidate.GeoObjectCollection) return null
  return candidate as YmapsNamespace
}

const objectSignature = (rendered: LayerRenderObject): string =>
  JSON.stringify([rendered.kind, rendered.coordinates, rendered.properties, rendered.options])

const createYmapsObject = (ymaps: YmapsNamespace, rendered: LayerRenderObject): unknown | null => {
  try {
    if (rendered.kind === 'point') {
      return new ymaps.Placemark(rendered.coordinates, rendered.properties, rendered.options)
    }
    if (rendered.kind === 'line') {
      return new ymaps.Polyline(rendered.coordinates, rendered.properties, rendered.options)
    }
    return new ymaps.Polygon(rendered.coordinates, rendered.properties, rendered.options)
  } catch {
    // Один битый объект не должен срывать остальные
    return null
  }
}

export class LayersVectorLayer {
  private snapshot: LayersRenderSnapshot | null = null
  private map: LayerMap | null = null
  private collections = new Map<string, LayerCollection>()
  private mountedOrder: string[] = []
  private destroyed = false

  constructor(private readonly getMap: () => YmapsMapLike | null) {}

  public render(snapshot: LayersRenderSnapshot): void {
    if (this.destroyed) return
    this.snapshot = snapshot
    this.apply()
  }

  /** Синхронизирует коллекции с текущим экземпляром карты. */
  public syncMap(): void {
    if (this.destroyed) return
    const map = this.getMap() as LayerMap | null
    if (map !== this.map) {
      this.detachFromMap()
      this.map = map
    }
    if (this.snapshot) {
      this.apply()
    }
  }

  private detachFromMap(): void {
    if (this.map?.geoObjects) {
      for (const entry of this.collections.values()) {
        try {
          this.map.geoObjects.remove(entry.collection)
        } catch {
          // Старая карта могла быть уничтожена
        }
      }
    }
    this.collections.clear()
    this.mountedOrder = []
  }

  private apply(): void {
    const snapshot = this.snapshot
    if (!snapshot) return
    const map = this.map ?? (this.getMap() as LayerMap | null)
    if (!map) return
    if (map !== this.map) {
      this.detachFromMap()
      this.map = map
    }
    const geoObjects = map.geoObjects
    const ymaps = getYmaps()
    if (!geoObjects || !ymaps) return

    const activeOrder: string[] = []
    for (const item of snapshot.layers) {
      const layer = item.layer
      if (layer.kind !== 'local' || !item.geometry || !layer.visible) {
        this.removeLayer(layer.id)
        continue
      }
      activeOrder.push(layer.id)
      let entry = this.collections.get(layer.id)
      if (!entry) {
        entry = {
          collection: new ymaps.GeoObjectCollection(),
          objects: new Map(),
        }
        this.collections.set(layer.id, entry)
      }
      this.applyObjects(entry, ymaps, item.geometry, layer)
    }

    for (const layerId of Array.from(this.collections.keys())) {
      if (!activeOrder.includes(layerId)) {
        this.removeLayer(layerId)
      }
    }

    // В списке слоёв верхний — первый. В ymaps позже добавленная коллекция
    // рисуется выше, поэтому добавляем в обратном порядке.
    const reversedOrder = [...activeOrder].reverse()
    if (!this.sameOrder(reversedOrder)) {
      for (const layerId of this.mountedOrder) {
        const entry = this.collections.get(layerId)
        if (!entry) continue
        try {
          geoObjects.remove(entry.collection)
        } catch {
          // Коллекция могла быть уже снята
        }
      }
      for (const layerId of reversedOrder) {
        const entry = this.collections.get(layerId)
        if (!entry) continue
        try {
          geoObjects.add(entry.collection)
        } catch {
          // Карта могла быть уничтожена
        }
      }
      this.mountedOrder = reversedOrder
    }
  }

  private applyObjects(
    entry: LayerCollection,
    ymaps: YmapsNamespace,
    geometry: NonNullable<LayersRenderSnapshot['layers'][number]['geometry']>,
    layer: Extract<LayersRenderSnapshot['layers'][number]['layer'], { kind: 'local' }>,
  ): void {
    const rendered = buildLayerRenderObjects(layer, geometry)
    const next = new Map<string, { object: unknown; signature: string }>()

    rendered.forEach((item, index) => {
      const key = `${index}:${item.kind}`
      const signature = objectSignature(item)
      const existing = entry.objects.get(key)
      if (existing && existing.signature === signature) {
        next.set(key, existing)
        return
      }
      if (existing) {
        try {
          entry.collection.remove(existing.object)
        } catch {
          // Объект мог быть уже снят
        }
      }
      const object = createYmapsObject(ymaps, item)
      if (!object) return
      try {
        entry.collection.add(object)
      } catch {
        return
      }
      next.set(key, { object, signature })
    })

    for (const [key, existing] of entry.objects) {
      if (next.has(key)) continue
      try {
        entry.collection.remove(existing.object)
      } catch {
        // Объект мог быть уже снят
      }
    }
    entry.objects = next
  }

  private sameOrder(order: readonly string[]): boolean {
    if (order.length !== this.mountedOrder.length) return false
    return order.every((layerId, index) => this.mountedOrder[index] === layerId)
  }

  private removeLayer(layerId: string): void {
    const entry = this.collections.get(layerId)
    if (!entry) return
    if (this.map?.geoObjects) {
      try {
        this.map.geoObjects.remove(entry.collection)
      } catch {
        // Карта могла быть уничтожена
      }
    }
    entry.collection.removeAll?.()
    this.collections.delete(layerId)
    this.mountedOrder = this.mountedOrder.filter((id) => id !== layerId)
  }

  public destroy(): void {
    this.destroyed = true
    this.detachFromMap()
    this.snapshot = null
    this.map = null
  }
}
