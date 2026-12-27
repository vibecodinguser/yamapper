import { getPointForGeometry } from '@/lib/geometry'
import type { NmapIndex, NmapPoint } from '@/lib/nmap_index'
import {
  type ClipboardPart,
  cloneClipboard,
  type GeometryClipboard,
  type IndexObjectsSnapshot,
  isFiniteCoordinate,
} from './types'

/** Одна широтная степень в метрах: для сдвига в несколько метров достаточно. */
export const METERS_PER_DEGREE = 111_320

export type MetersShift = {
  dx: number
  dy: number
}

const readShift = (shift?: Partial<MetersShift>): MetersShift => ({
  dx: Number.isFinite(shift?.dx) ? Number(shift?.dx) : 0,
  dy: Number.isFinite(shift?.dy) ? Number(shift?.dy) : 0,
})

/** Первая точка любой вложенности в порядке `[долгота, широта]`. */
export const firstCoordinate = (coordinates: unknown): [number, number] | null => {
  if (!Array.isArray(coordinates)) return null
  if (isFiniteCoordinate(coordinates)) return [coordinates[0], coordinates[1]]
  for (const child of coordinates) {
    const found = firstCoordinate(child)
    if (found) return found
  }
  return null
}

/** Перевод сдвига в метрах в приращение координат на широте якоря. */
export const metersToGeoDelta = (
  anchorLatitude: number,
  shift: Partial<MetersShift>,
): [number, number] => {
  const { dx, dy } = readShift(shift)
  const latitude = Number.isFinite(anchorLatitude) ? anchorLatitude : 0
  const cosLatitude = Math.max(Math.cos((latitude * Math.PI) / 180), 1e-6)
  const deltaLat = dy / METERS_PER_DEGREE
  const deltaLon = dx / (METERS_PER_DEGREE * cosLatitude)
  return [deltaLon, deltaLat]
}

/** Переносит координаты на вектор `[dLon, dLat]` с учётом типа геометрии. */
export const translateByDelta = (
  coordinates: unknown,
  delta: [number, number],
  geometryType?: string | null,
): unknown => {
  if (geometryType === 'Circle' && Array.isArray(coordinates)) {
    const [center, radius] = coordinates
    if (!isFiniteCoordinate(center)) return coordinates
    return [[center[0] + delta[0], center[1] + delta[1]], radius]
  }
  if (!Array.isArray(coordinates)) return coordinates
  if (isFiniteCoordinate(coordinates)) {
    return [coordinates[0] + delta[0], coordinates[1] + delta[1]]
  }
  return coordinates.map((child) => translateByDelta(child, delta, null))
}

/** Сдвиг координат на `dx`/`dy` метров; якорь широты — первая точка. */
export const shiftCoordinatesByMeters = (
  coordinates: unknown,
  shift: Partial<MetersShift>,
  geometryType?: string | null,
): unknown => {
  const { dx, dy } = readShift(shift)
  if (dx === 0 && dy === 0) {
    return translateByDelta(coordinates, [0, 0], geometryType)
  }
  const anchor = firstCoordinate(coordinates)
  if (!anchor) return coordinates
  const delta = metersToGeoDelta(anchor[1], { dx, dy })
  return translateByDelta(coordinates, delta, geometryType)
}

export const isClosedRing = (coordinates: readonly number[][]): boolean => {
  if (coordinates.length < 4) return false
  const first = coordinates[0]
  const last = coordinates[coordinates.length - 1]
  return first[0] === last[0] && first[1] === last[1]
}

const closeRing = (coordinates: readonly number[][]): number[][] | null => {
  if (coordinates.length < 3) return null
  const result = coordinates.map((point) => [point[0], point[1]])
  if (isClosedRing(result)) return result
  result.push([result[0][0], result[0][1]])
  return result
}

/**
 * Угадывает тип геометрии по координатам, когда редактор его не отдал.
 *
 * Возвращает `null`, если форма координат не похожа ни на один тип.
 */
export const inferGeometryType = (coordinates: unknown): string | null => {
  if (!Array.isArray(coordinates) || coordinates.length === 0) return null
  if (isFiniteCoordinate(coordinates)) return 'Point'
  const first = coordinates[0]
  if (!Array.isArray(first)) return null
  if (isFiniteCoordinate(first)) return 'LineString'
  const second = first[0]
  if (!Array.isArray(second)) return null
  if (isFiniteCoordinate(second)) {
    return isClosedRing(first as number[][]) ? 'Polygon' : 'MultiLineString'
  }
  const third = second[0]
  if (!Array.isArray(third)) return null
  if (isFiniteCoordinate(third)) return 'MultiPolygon'
  return null
}

/** Угадывает тип геометрии по частям буфера. */
export const inferGeometryTypeFromParts = (parts: readonly ClipboardPart[]): string | null => {
  if (parts.length === 0) return null
  const [first] = parts
  if (parts.length === 1) {
    if (first.coordinates.length === 1) return 'Point'
    return isClosedRing(first.coordinates) ? 'Polygon' : 'LineString'
  }
  return parts.every((part) => isClosedRing(part.coordinates)) ? 'Polygon' : 'MultiLineString'
}

/**
 * Геометрия редактора → части буфера.
 *
 * Поддерживаются точки, линии, полигоны и мультигеометрии. Круг не является
 * набором точек и в буфер не переносится.
 */
export const geometryToParts = (
  geometryType: string | null,
  coordinates: unknown,
): ClipboardPart[] | null => {
  const type = geometryType ?? inferGeometryType(coordinates)
  if (type === 'Point') {
    return isFiniteCoordinate(coordinates)
      ? [{ coordinates: [[coordinates[0], coordinates[1]]], name: null }]
      : null
  }
  if (type === 'LineString') {
    if (!Array.isArray(coordinates) || coordinates.length < 2) return null
    if (!coordinates.every(isFiniteCoordinate)) return null
    return [
      {
        coordinates: coordinates.map((point) => [point[0], point[1]]),
        name: null,
      },
    ]
  }
  if (type === 'Polygon') {
    if (!Array.isArray(coordinates) || coordinates.length === 0) return null
    const parts: ClipboardPart[] = []
    for (const ring of coordinates) {
      if (!Array.isArray(ring) || ring.length < 3 || !ring.every(isFiniteCoordinate)) continue
      parts.push({
        coordinates: ring.map((point) => [point[0], point[1]]),
        name: null,
      })
    }
    return parts.length > 0 ? parts : null
  }
  if (type === 'MultiLineString') {
    if (!Array.isArray(coordinates) || coordinates.length === 0) return null
    const parts: ClipboardPart[] = []
    for (const line of coordinates) {
      if (!Array.isArray(line) || line.length < 2 || !line.every(isFiniteCoordinate)) continue
      parts.push({
        coordinates: line.map((point) => [point[0], point[1]]),
        name: null,
      })
    }
    return parts.length > 0 ? parts : null
  }
  if (type === 'MultiPolygon') {
    if (!Array.isArray(coordinates) || coordinates.length === 0) return null
    const parts: ClipboardPart[] = []
    for (const polygon of coordinates) {
      if (!Array.isArray(polygon)) continue
      for (const ring of polygon) {
        if (!Array.isArray(ring) || ring.length < 3 || !ring.every(isFiniteCoordinate)) continue
        parts.push({
          coordinates: ring.map((point) => [point[0], point[1]]),
          name: null,
        })
      }
    }
    return parts.length > 0 ? parts : null
  }
  return null
}

/**
 * Части буфера → координаты для геометрии заданного типа.
 *
 * Форма результата повторяет `geometry.getCoordinates()` Яндекс.Карт: точка —
 * пара чисел, линия — массив точек, полигон — массив колец.
 */
export const partsToGeometryCoordinates = (
  geometryType: string | null,
  parts: readonly ClipboardPart[],
): unknown | null => {
  if (parts.length === 0) return null
  const type = geometryType ?? inferGeometryTypeFromParts(parts)
  if (!type) return null

  if (type === 'Point') {
    const point = parts[0]?.coordinates[0]
    return point && isFiniteCoordinate(point) ? [point[0], point[1]] : null
  }

  if (type === 'LineString') {
    const line = parts.find((part) => part.coordinates.length >= 2)
    if (!line) return null
    return line.coordinates.map((point) => [point[0], point[1]])
  }

  if (type === 'MultiLineString') {
    const lines = parts
      .filter((part) => part.coordinates.length >= 2)
      .map((part) => part.coordinates.map((point) => [point[0], point[1]]))
    return lines.length > 0 ? lines : null
  }

  if (type === 'Polygon') {
    const rings: number[][][] = []
    for (const part of parts) {
      const ring = closeRing(part.coordinates)
      if (ring) rings.push(ring)
    }
    return rings.length > 0 ? rings : null
  }

  if (type === 'MultiPolygon') {
    const polygons: number[][][][] = []
    for (const part of parts) {
      const ring = closeRing(part.coordinates)
      if (ring) polygons.push([ring])
    }
    return polygons.length > 0 ? polygons : null
  }

  return null
}

/** Сдвигает части буфера общим вектором, считая якорь по первой точке. */
export const shiftClipboard = (
  clipboard: GeometryClipboard,
  shift?: Partial<MetersShift>,
): GeometryClipboard => {
  const clone = cloneClipboard(clipboard)
  const { dx, dy } = readShift(shift)
  if (dx === 0 && dy === 0) return clone
  const anchor = firstCoordinate(clone.parts[0]?.coordinates)
  if (!anchor) return clone
  const delta = metersToGeoDelta(anchor[1], { dx, dy })
  return {
    ...clone,
    parts: clone.parts.map((part) => ({
      ...part,
      coordinates: part.coordinates.map((point) => [point[0] + delta[0], point[1] + delta[1]]),
    })),
  }
}

export type ShiftIndexResult = {
  index: NmapIndex
  shiftedIds: string[]
  missingIds: string[]
}

/** Сдвигает объекты `index.json` на `dx`/`dy` метров, сохраняя их id. */
export const shiftIndexObjects = (
  index: NmapIndex,
  objectIds: readonly string[],
  shift?: Partial<MetersShift>,
): ShiftIndexResult => {
  const { dx, dy } = readShift(shift)
  const paths: Record<string, number[][]> = { ...(index.paths ?? {}) }
  const points: Record<string, NmapPoint> = { ...(index.points ?? {}) }
  const shiftedIds: string[] = []
  const missingIds: string[] = []
  const seen = new Set<string>()

  for (const id of objectIds) {
    if (seen.has(id)) continue
    seen.add(id)

    const path = index.paths?.[id]
    const point = index.points?.[id]
    if (!path && !point) {
      missingIds.push(id)
      continue
    }

    const anchor = path ? firstCoordinate(path) : point ? firstCoordinate(point.coords) : null
    if (!anchor) {
      missingIds.push(id)
      continue
    }

    const delta = metersToGeoDelta(anchor[1], { dx, dy })
    if (path) {
      paths[id] = translateByDelta(path, delta, 'LineString') as number[][]
    }
    if (point) {
      const coords = translateByDelta(point.coords, delta, null) as [number, number]
      points[id] = { ...point, coords }
    }
    shiftedIds.push(id)
  }

  return {
    index: { paths, points },
    shiftedIds,
    missingIds,
  }
}

export type IndexObjectIdFactory = () => string

const allocateObjectId = (taken: Set<string>, newId: IndexObjectIdFactory): string | null => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = newId()
    if (typeof candidate !== 'string' || candidate.length === 0) continue
    if (taken.has(candidate)) continue
    taken.add(candidate)
    return candidate
  }
  return null
}

const collectTakenIds = (index: NmapIndex): Set<string> => {
  const taken = new Set<string>()
  for (const id of Object.keys(index.paths ?? {})) taken.add(id)
  for (const id of Object.keys(index.points ?? {})) taken.add(id)
  return taken
}

const shiftObjectEntries = (
  path: number[][] | undefined,
  point: NmapPoint | undefined,
  shift: MetersShift,
): { path?: number[][]; point?: NmapPoint } | null => {
  const anchor = path ? firstCoordinate(path) : point ? firstCoordinate(point.coords) : null
  if (!anchor) return null
  const delta = metersToGeoDelta(anchor[1], shift)
  const result: { path?: number[][]; point?: NmapPoint } = {}
  if (path) {
    result.path = translateByDelta(path, delta, 'LineString') as number[][]
  }
  if (point) {
    result.point = {
      ...point,
      coords: translateByDelta(point.coords, delta, null) as [number, number],
    }
  }
  return result
}

export type DuplicateIndexResult = {
  index: NmapIndex
  addedIds: string[]
  missingIds: string[]
}

/**
 * Дублирует объекты `index.json` с новыми id.
 *
 * Исходные id не переносятся, поэтому вставка в ту же или другую дату не
 * конфликтует с существующими объектами.
 */
export const duplicateIndexObjects = (
  index: NmapIndex,
  objectIds: readonly string[],
  options: {
    shift?: Partial<MetersShift>
    newId: IndexObjectIdFactory
  },
): DuplicateIndexResult => {
  const paths: Record<string, number[][]> = { ...(index.paths ?? {}) }
  const points: Record<string, NmapPoint> = { ...(index.points ?? {}) }
  const taken = collectTakenIds(index)
  const addedIds: string[] = []
  const missingIds: string[] = []
  const shift = readShift(options.shift)
  const seen = new Set<string>()

  for (const id of objectIds) {
    if (seen.has(id)) continue
    seen.add(id)

    const path = index.paths?.[id]
    const point = index.points?.[id]
    if (!path && !point) {
      missingIds.push(id)
      continue
    }
    const shifted = shiftObjectEntries(path, point, shift)
    if (!shifted) {
      missingIds.push(id)
      continue
    }
    const newId = allocateObjectId(taken, options.newId)
    if (!newId) throw new Error('Не удалось выделить новый id объекта')

    if (shifted.path) paths[newId] = shifted.path
    if (shifted.point) points[newId] = shifted.point
    addedIds.push(newId)
  }

  return { index: { paths, points }, addedIds, missingIds }
}

export type PasteClipboardResult = {
  index: NmapIndex
  addedIds: string[]
}

/** Вставляет геометрию из буфера в `index.json` с новыми UUID. */
export const pasteClipboardIntoIndex = (
  index: NmapIndex,
  clipboard: GeometryClipboard,
  options: {
    shift?: Partial<MetersShift>
    newId: IndexObjectIdFactory
  },
): PasteClipboardResult => {
  const shifted = shiftClipboard(clipboard, options.shift)
  const paths: Record<string, number[][]> = { ...(index.paths ?? {}) }
  const points: Record<string, NmapPoint> = { ...(index.points ?? {}) }
  const taken = collectTakenIds(index)
  const addedIds: string[] = []

  for (const part of shifted.parts) {
    const id = allocateObjectId(taken, options.newId)
    if (!id) throw new Error('Не удалось выделить новый id объекта')

    const coordinates = part.coordinates.map((point) => [point[0], point[1]])
    if (coordinates.length === 1) {
      points[id] = { coords: [coordinates[0][0], coordinates[0][1]], desc: part.name ?? '' }
    } else {
      paths[id] = coordinates
      const geometryType = isClosedRing(coordinates) ? 'Polygon' : 'LineString'
      const representative = getPointForGeometry(geometryType, coordinates) ?? coordinates[0]
      points[id] = {
        coords: [representative[0], representative[1]],
        desc: part.name ?? '',
      }
    }
    addedIds.push(id)
  }

  return { index: { paths, points }, addedIds }
}

/** Снимок объектов перед изменением: по нему сдвиг партии отменяется одной записью. */
export const snapshotIndexObjects = (
  index: NmapIndex,
  objectIds: readonly string[],
): IndexObjectsSnapshot => {
  const paths: Record<string, number[][]> = {}
  const points: Record<string, NmapPoint> = {}
  for (const id of objectIds) {
    const path = index.paths?.[id]
    if (path) paths[id] = path.map((point) => [point[0], point[1]])
    const point = index.points?.[id]
    if (point) {
      points[id] = {
        ...point,
        coords: [point.coords[0], point.coords[1]],
      }
    }
  }
  return { paths, points }
}

export type RestoreIndexResult = {
  index: NmapIndex
  restoredCount: number
}

/** Возвращает сохранённые объекты в `index.json`, не трогая остальные. */
export const restoreIndexObjects = (
  index: NmapIndex,
  snapshot: IndexObjectsSnapshot,
): RestoreIndexResult => {
  const paths: Record<string, number[][]> = { ...(index.paths ?? {}) }
  const points: Record<string, NmapPoint> = { ...(index.points ?? {}) }
  const restored = new Set<string>()

  for (const [id, coordinates] of Object.entries(snapshot.paths ?? {})) {
    paths[id] = coordinates.map((point) => [point[0], point[1]])
    restored.add(id)
  }
  for (const [id, point] of Object.entries(snapshot.points ?? {})) {
    points[id] = { ...point, coords: [point.coords[0], point.coords[1]] }
    restored.add(id)
  }

  return {
    index: { paths, points },
    restoredCount: restored.size,
  }
}

export type ClipboardShape = {
  kind: 'point' | 'line' | 'polygon' | 'parts'
  parts: number
  points: number
}

/** Что лежит в буфере: для подписи в панели и тестов. */
export const clipboardShape = (clipboard: GeometryClipboard | null): ClipboardShape | null => {
  if (!clipboard || clipboard.parts.length === 0) return null
  const points = clipboard.parts.reduce((total, part) => total + part.coordinates.length, 0)
  if (clipboard.parts.length > 1) {
    return { kind: 'parts', parts: clipboard.parts.length, points }
  }
  const coordinates = clipboard.parts[0].coordinates
  if (coordinates.length === 1) {
    return { kind: 'point', parts: 1, points }
  }
  if (isClosedRing(coordinates)) {
    return { kind: 'polygon', parts: 1, points }
  }
  return { kind: 'line', parts: 1, points }
}
