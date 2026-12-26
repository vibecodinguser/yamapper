/**
 * Слой подсветки измеряемых полигонов поверх карты. Использует штатные
 * геообъекты Яндекс.Карт, не перехватывает клики и снимается при выключении
 * инструмента.
 */
import type { AreaMapLike, AreaPolygon } from './geometry'

type GeoObjectsLike = {
  add?: (object: unknown) => unknown
  remove?: (object: unknown) => unknown
}

type YmapsPolygon = new (
  coordinates: number[][][],
  properties: Record<string, unknown>,
  options: Record<string, unknown>,
) => unknown

type YmapsLike = {
  Polygon?: YmapsPolygon
}

export type AreaMeasureOverlayState = {
  polygons: readonly AreaPolygon[]
}

export type AreaMeasureOverlay = {
  show: (map: AreaMapLike | null, state: AreaMeasureOverlayState) => void
  clear: () => void
}

const readYmap = (map: AreaMapLike | null): AreaMapLike | null => {
  if (!map) return null
  if (typeof map.getYMap === 'function') {
    try {
      const inner = map.getYMap()
      if (inner && typeof inner === 'object') return inner as AreaMapLike
    } catch {
      // Обёртка могла быть уничтожена
    }
  }
  return map
}

const readYmaps = (getYmaps?: () => unknown): YmapsLike | null => {
  const candidate = getYmaps
    ? getYmaps()
    : (globalThis as Record<string, unknown> & { ymaps?: unknown }).ymaps
  if (!candidate || typeof candidate !== 'object') return null
  return candidate as YmapsLike
}

const readGeoObjects = (map: AreaMapLike | null): GeoObjectsLike | null => {
  const actual = readYmap(map)
  const collection = actual?.geoObjects as GeoObjectsLike | undefined
  if (!collection?.add || !collection?.remove) return null
  return collection
}

const FILL_COLOR = 'rgba(255, 204, 0, 0.25)'
const STROKE_COLOR = '#ffcc00'

export const createAreaMeasureOverlay = (getYmaps?: () => unknown): AreaMeasureOverlay => {
  let host: GeoObjectsLike | null = null
  let objects: unknown[] = []

  const clear = (): void => {
    if (host) {
      for (const object of objects) {
        try {
          host.remove?.(object)
        } catch {
          // Карта могла быть уничтожена
        }
      }
    }
    host = null
    objects = []
  }

  const show = (map: AreaMapLike | null, state: AreaMeasureOverlayState): void => {
    clear()
    const collection = readGeoObjects(map)
    if (!collection) return
    const ymaps = readYmaps(getYmaps)
    if (!ymaps?.Polygon) return
    host = collection

    for (const polygon of state.polygons) {
      try {
        const object = new ymaps.Polygon(
          [polygon.outer, ...polygon.holes],
          {},
          {
            fill: true,
            fillColor: FILL_COLOR,
            fillOpacity: 1,
            stroke: true,
            strokeColor: STROKE_COLOR,
            strokeWidth: 2,
            interactive: false,
          },
        )
        collection.add?.(object)
        objects.push(object)
      } catch {
        // Один полигон не должен срывать остальные
      }
    }
  }

  return { show, clear }
}
