/**
 * Слой подсветки измерения площади поверх карты: контуры измеряемых объектов
 * и отмеченная пользователем область. Использует штатные геообъекты Яндекс.Карт,
 * не перехватывает клики и снимается при выключении инструмента.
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

type YmapsPolyline = new (
  coordinates: number[][],
  properties: Record<string, unknown>,
  options: Record<string, unknown>,
) => unknown

type YmapsPlacemark = new (
  coordinates: number[],
  properties: Record<string, unknown>,
  options: Record<string, unknown>,
) => unknown

type YmapsLike = {
  Polygon?: YmapsPolygon
  Polyline?: YmapsPolyline
  Placemark?: YmapsPlacemark
}

export type AreaMeasureOverlayState = {
  polygons: readonly AreaPolygon[]
  points: readonly number[][]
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

  const add = (collection: GeoObjectsLike, object: unknown): void => {
    try {
      collection.add?.(object)
      objects.push(object)
    } catch {
      // Один объект не должен срывать остальные
    }
  }

  const show = (map: AreaMapLike | null, state: AreaMeasureOverlayState): void => {
    clear()
    const collection = readGeoObjects(map)
    if (!collection) return
    const ymaps = readYmaps(getYmaps)
    if (!ymaps) return
    host = collection

    if (ymaps.Polygon) {
      for (const polygon of state.polygons) {
        add(
          collection,
          new ymaps.Polygon(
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
          ),
        )
      }
    }

    if (state.points.length >= 3) {
      if (ymaps.Polygon) {
        add(
          collection,
          new ymaps.Polygon(
            [state.points.map((point) => point.slice())],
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
          ),
        )
      }
    } else if (state.points.length >= 2 && ymaps.Polyline) {
      add(
        collection,
        new ymaps.Polyline(
          state.points.map((point) => point.slice()),
          {},
          { strokeColor: STROKE_COLOR, strokeWidth: 2, interactive: false },
        ),
      )
    }

    if (ymaps.Placemark) {
      for (const point of state.points) {
        add(
          collection,
          new ymaps.Placemark(
            point.slice(),
            {},
            { preset: 'islands#yellowIcon', interactive: false },
          ),
        )
      }
    }
  }

  return { show, clear }
}
