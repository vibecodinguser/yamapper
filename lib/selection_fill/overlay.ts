/**
 * Слой заливки выделения поверх карты.
 *
 * Использует штатные полигоны Яндекс.Карт: они не мешают выделению редактора,
 * не перехватывают клики и снимаются вместе с остановкой активности. На карту
 * добавляются только внешние кольца с отверстиями, без обводки.
 */
import { selectionFillRgba } from './core'

type PolygonOptions = {
  fill: boolean
  fillColor: string
  fillOpacity: number
  stroke: boolean
  interactive: boolean
}

type YmapsPolygonConstructor = new (
  coordinates: number[][][],
  properties: Record<string, unknown>,
  options: PolygonOptions,
) => unknown

type YmapsLike = {
  Polygon?: YmapsPolygonConstructor
}

type GeoObjectsLike = {
  add?: (object: unknown) => unknown
  remove?: (object: unknown) => unknown
}

export type OverlayMapLike = {
  geoObjects?: GeoObjectsLike | null
  getYMap?: () => unknown
}

export type OverlayPolygon = {
  outer: number[][]
  holes: number[][][]
  color: string
}

export type SelectionFillOverlay = {
  show: (map: OverlayMapLike, polygons: readonly OverlayPolygon[]) => void
  clear: () => void
  count: () => number
}

const readYmap = (map: OverlayMapLike): OverlayMapLike | null => {
  if (typeof map.getYMap === 'function') {
    try {
      const inner = map.getYMap()
      if (inner && typeof inner === 'object') return inner as OverlayMapLike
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

export const createSelectionFillOverlay = (getYmaps?: () => unknown): SelectionFillOverlay => {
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

  const show = (map: OverlayMapLike, polygons: readonly OverlayPolygon[]): void => {
    clear()
    if (polygons.length === 0) return

    const actualMap = readYmap(map)
    const collection = actualMap?.geoObjects
    if (!collection?.add || !collection.remove) return

    const ymaps = readYmaps(getYmaps)
    if (!ymaps?.Polygon) return

    host = collection
    for (const polygon of polygons) {
      try {
        const object = new ymaps.Polygon(
          [polygon.outer, ...polygon.holes],
          {},
          {
            fill: true,
            fillColor: selectionFillRgba(polygon.color),
            fillOpacity: 1,
            stroke: false,
            interactive: false,
          },
        )
        collection.add(object)
        objects.push(object)
      } catch {
        // Один полигон не должен срывать остальные
      }
    }
  }

  return {
    show,
    clear,
    count: () => objects.length,
  }
}
