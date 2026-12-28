/**
 * Геометрия измерения площади в редакторе Народной карты.
 *
 * Координаты полигонов и линий НЯК — `[долгота, широта]` в градусах. Площадь
 * считается по сферической формуле (как на сфере радиусом Земли), а не по
 * плоским градусам: иначе на больших контурах и в высоких широтах результат
 * заметно уезжает. Замкнутые линейные контуры собираются в кольца тем же
 * способом, что и заливка выделения.
 */
import {
  assembleClosedRings,
  buildFillPolygons,
  type FillPolygon,
  isLineCoordinates,
  type LineCoordinates,
  readCollectionItems,
  readSlaveObjectsByRole,
  uniqueClosedRings,
} from '@/lib/selection_fill/geometry'

export type { LineCoordinates }

export type AreaPolygon = FillPolygon

const EARTH_RADIUS_METERS = 6_371_008.8
const MAX_TRAVERSAL_DEPTH = 12

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const safeCall = <T>(action: () => T): T | null => {
  try {
    return action()
  } catch {
    return null
  }
}

type GeometryLike = {
  getType?: () => string
  getCoordinates?: () => unknown
  isTypeOf?: (type: string) => boolean
}

type GeoObjectLike = {
  getGeometry?: () => GeometryLike | null
  getSlaves?: () => unknown
}

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180

/** Приводит кольцо к замкнутому виду; некорректные точки отбрасываются. */
export const normalizeRing = (raw: unknown): LineCoordinates | null => {
  if (!Array.isArray(raw) || raw.length < 3) return null
  const points: LineCoordinates = []
  for (const item of raw) {
    if (!Array.isArray(item) || item.length < 2) return null
    const lon = Number(item[0])
    const lat = Number(item[1])
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
    const last = points[points.length - 1]
    if (last && last[0] === lon && last[1] === lat) continue
    points.push([lon, lat])
  }
  if (points.length < 3) return null
  const first = points[0]
  const last = points[points.length - 1]
  if (first[0] !== last[0] || first[1] !== last[1]) points.push([first[0], first[1]])
  return points
}

/**
 * Площадь кольца на сфере в квадратных метрах.
 *
 * Формула сферического избытка: сумма по рёбрам
 * `(λ₂ − λ₁) · (sin φ₁ + sin φ₂)`, умноженная на `R² / 2`. Для колец
 * типичного размера даёт точность лучше процента от эталона; направление
 * обхода не важно, берётся модуль.
 */
export const ringAreaM2 = (ring: LineCoordinates): number => {
  if (!Array.isArray(ring) || ring.length < 3) return 0
  let sum = 0
  for (let index = 0; index < ring.length - 1; index += 1) {
    const current = ring[index]
    const next = ring[index + 1]
    const lon1 = Number(current[0])
    const lat1 = Number(current[1])
    const lon2 = Number(next[0])
    const lat2 = Number(next[1])
    if (
      !Number.isFinite(lon1) ||
      !Number.isFinite(lat1) ||
      !Number.isFinite(lon2) ||
      !Number.isFinite(lat2)
    ) {
      return 0
    }
    let dLon = toRadians(lon2 - lon1)
    // Переход через антимеридиан: кратчайшая дуга не должна обходить планету.
    while (dLon > Math.PI) dLon -= Math.PI * 2
    while (dLon < -Math.PI) dLon += Math.PI * 2
    sum += dLon * (Math.sin(toRadians(lat1)) + Math.sin(toRadians(lat2)))
  }
  return (Math.abs(sum) * EARTH_RADIUS_METERS * EARTH_RADIUS_METERS) / 2
}

/**
 * Длина кольца на сфере в метрах: сумма расстояний между соседними точками.
 *
 * Кольцо должно быть замкнуто (как после `normalizeRing`): замыкающий отрезок
 * уже входит в список точек.
 */
export const ringPerimeterM = (ring: LineCoordinates): number => {
  if (!Array.isArray(ring) || ring.length < 2) return 0
  let total = 0
  for (let index = 0; index < ring.length - 1; index += 1) {
    const current = ring[index]
    const next = ring[index + 1]
    const lon1 = Number(current[0])
    const lat1 = Number(current[1])
    const lon2 = Number(next[0])
    const lat2 = Number(next[1])
    if (
      !Number.isFinite(lon1) ||
      !Number.isFinite(lat1) ||
      !Number.isFinite(lon2) ||
      !Number.isFinite(lat2)
    ) {
      return 0
    }
    const phi1 = toRadians(lat1)
    const phi2 = toRadians(lat2)
    const dPhi = phi2 - phi1
    const dLambda = toRadians(lon2 - lon1)
    const haversine =
      Math.sin(dPhi / 2) ** 2 + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2
    total += 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(haversine)))
  }
  return total
}

/** Площадь полигона: внешнее кольцо минус отверстия. */
export const polygonAreaM2 = (polygon: AreaPolygon): number => {
  const outer = normalizeRing(polygon.outer)
  if (!outer) return 0
  let area = ringAreaM2(outer)
  for (const hole of polygon.holes) {
    const normalized = normalizeRing(hole)
    if (normalized) area -= ringAreaM2(normalized)
  }
  return Math.max(0, area)
}

export const totalAreaM2 = (polygons: readonly AreaPolygon[]): number =>
  polygons.reduce((sum, polygon) => sum + polygonAreaM2(polygon), 0)

/** Периметр полигона: внешний контур плюс границы всех отверстий. */
export const polygonPerimeterM = (polygon: AreaPolygon): number => {
  const outer = normalizeRing(polygon.outer)
  if (!outer) return 0
  let perimeter = ringPerimeterM(outer)
  for (const hole of polygon.holes) {
    const normalized = normalizeRing(hole)
    if (normalized) perimeter += ringPerimeterM(normalized)
  }
  return perimeter
}

export const totalPerimeterM = (polygons: readonly AreaPolygon[]): number =>
  polygons.reduce((sum, polygon) => sum + polygonPerimeterM(polygon), 0)

/** Площадь свободно отмеченной области по её точкам. */
export const drawnAreaM2 = (points: LineCoordinates): number => {
  const ring = normalizeRing(points)
  return ring ? ringAreaM2(ring) : 0
}

const readGeometryType = (geometry: GeometryLike): string | null => {
  if (typeof geometry.getType === 'function') {
    const type = safeCall(() => geometry.getType?.())
    if (typeof type === 'string' && type) return type
  }
  if (typeof geometry.isTypeOf === 'function') {
    for (const type of ['LineString', 'MultiLineString', 'Polygon', 'MultiPolygon']) {
      if (safeCall(() => geometry.isTypeOf?.(type)) === true) return type
    }
  }
  return null
}

const isClosedRingLike = (ring: unknown): boolean => {
  if (!Array.isArray(ring) || ring.length < 4) return false
  const first = ring[0]
  const last = ring[ring.length - 1]
  return (
    Array.isArray(first) &&
    Array.isArray(last) &&
    first.length >= 2 &&
    last.length >= 2 &&
    Number(first[0]) === Number(last[0]) &&
    Number(first[1]) === Number(last[1])
  )
}

const readPolygonRingsFromGeometry = (geometry: GeometryLike): LineCoordinates[] => {
  const type = readGeometryType(geometry)
  const coordinates = safeCall(() => geometry.getCoordinates?.())
  if (!Array.isArray(coordinates) || coordinates.length === 0) return []

  const rings: LineCoordinates[] = []
  const pushRing = (value: unknown): void => {
    const ring = normalizeRing(value)
    if (ring) rings.push(ring)
  }

  const polygonLike =
    type === 'Polygon' ||
    (type === null &&
      coordinates.every((ring) => isClosedRingLike(ring)) &&
      coordinates.some((ring) => Array.isArray(ring)))
  const multiPolygonLike =
    type === 'MultiPolygon' ||
    (type === null &&
      coordinates.every(
        (polygon) =>
          Array.isArray(polygon) &&
          polygon.length > 0 &&
          polygon.every((ring) => isClosedRingLike(ring)),
      ))

  if (polygonLike) {
    for (const ring of coordinates) pushRing(ring)
  } else if (multiPolygonLike) {
    for (const polygon of coordinates) {
      if (Array.isArray(polygon)) {
        for (const ring of polygon) pushRing(ring)
      }
    }
  }

  return rings
}

const readLineStringsFromGeometry = (geometry: GeometryLike): LineCoordinates[] => {
  const type = readGeometryType(geometry)
  if (type === 'Polygon' || type === 'MultiPolygon' || type === 'Point' || type === 'MultiPoint') {
    return []
  }

  const coordinates = safeCall(() => geometry.getCoordinates?.())
  if (!Array.isArray(coordinates)) return []

  if (isLineCoordinates(coordinates)) {
    return type === null || type === 'LineString' || type === 'MultiLineString' ? [coordinates] : []
  }
  if (
    coordinates.length > 0 &&
    coordinates.every(isLineCoordinates) &&
    (type === 'MultiLineString' || type === null)
  ) {
    return coordinates
  }
  return []
}

const readRelationItems = (relation: unknown): unknown[] => {
  if (!isRecord(relation)) return []
  const current = safeCall(() =>
    (relation as { getCurrentGeoObjects?: () => unknown }).getCurrentGeoObjects?.(),
  )
  if (current) return readCollectionItems(current)
  const all = safeCall(() => (relation as { getGeoObjects?: () => unknown }).getGeoObjects?.())
  if (all) return readCollectionItems(all)
  return []
}

const readSlaveObjects = (node: unknown): unknown[] => {
  if (!isRecord(node)) return []
  const slaves = safeCall(() => (node as { getSlaves?: () => unknown }).getSlaves?.())
  if (!isRecord(slaves)) return []

  const result: unknown[] = []
  const visitRelation = (relation: unknown): void => {
    result.push(...readRelationItems(relation))
  }

  const forEach = (slaves as { forEach?: (callback: (value: unknown) => void) => unknown }).forEach
  if (typeof forEach === 'function') {
    safeCall(() =>
      forEach.call(slaves, (relation: unknown) => {
        visitRelation(relation)
      }),
    )
    return result
  }

  const get = (slaves as { get?: () => unknown }).get
  if (typeof get === 'function') {
    const values = safeCall(() => get.call(slaves))
    if (Array.isArray(values)) {
      for (const relation of values) visitRelation(relation)
    } else if (isRecord(values)) {
      for (const relation of Object.values(values)) visitRelation(relation)
    }
  }
  return result
}

/**
 * Собирает все площадные контуры из объекта НЯК и его частей.
 *
 * Поддерживаются обычные полигоны (`Polygon`/`MultiPolygon`) и замкнутые
 * линейные контуры, из которых в Народной карте состоят растительность,
 * водоёмы и АТД. Дубли и вложенные кольца (остров в озере) разбираются так же,
 * как у заливки выделения.
 */
export const collectAreaPolygons = (roots: readonly unknown[]): AreaPolygon[] => {
  const polygonRings: LineCoordinates[] = []
  const lines: LineCoordinates[] = []
  const visited = new Set<object>()

  const visit = (node: unknown, depth: number): void => {
    if (!isRecord(node) || visited.has(node) || depth > MAX_TRAVERSAL_DEPTH) return
    visited.add(node)
    const geometry = safeCall(() => (node as GeoObjectLike).getGeometry?.())
    if (isRecord(geometry)) {
      const typed = geometry as GeometryLike
      polygonRings.push(...readPolygonRingsFromGeometry(typed))
      lines.push(...readLineStringsFromGeometry(typed))
    }
    if (depth >= MAX_TRAVERSAL_DEPTH) return
    for (const slave of readSlaveObjects(node)) visit(slave, depth + 1)
  }

  for (const root of roots) visit(root, 0)
  const lineRings = assembleClosedRings(lines)
  return buildFillPolygons(uniqueClosedRings([...polygonRings, ...lineRings]))
}

/**
 * Достаёт объекты выбранной/открытой активности: сам geoObject, коллекции
 * элементов и (если есть роль) связанные контуры.
 */
export const readAreaRoots = (activity: {
  onViewAttrsRequest?: () => unknown
  params?: { geoObject?: unknown; [key: string]: unknown }
}): unknown[] => {
  const attrs = safeCall(() => activity.onViewAttrsRequest?.())
  const record = isRecord(attrs) ? attrs : {}
  const params = isRecord(activity.params) ? activity.params : {}
  const roots: unknown[] = []

  const geoObject = record.geoObject ?? params.geoObject
  if (isRecord(geoObject)) roots.push(geoObject)

  for (const key of ['elements', 'editableElements', 'nonEditableElements']) {
    const collection = record[key]
    if (collection) roots.push(...readCollectionItems(collection))
  }

  const roleCandidate = record.contourRoleId ?? params.contourRoleId
  if (typeof roleCandidate === 'string' && roleCandidate && isRecord(geoObject)) {
    roots.push(...readSlaveObjectsByRole(geoObject, roleCandidate))
  }

  return roots
}

export type AreaMapLike = {
  geoObjects?: unknown
  getYMap?: () => unknown
}

export const unwrapAreaMap = (map: unknown): AreaMapLike | null => {
  if (!isRecord(map)) return null
  const wrapper = map as AreaMapLike
  if (typeof wrapper.getYMap === 'function') {
    const inner = safeCall(() => wrapper.getYMap?.())
    if (isRecord(inner)) return inner as AreaMapLike
  }
  return wrapper
}
