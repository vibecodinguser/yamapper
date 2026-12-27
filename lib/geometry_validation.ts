import { MAX_POINTS_LIMIT } from '@/lib/point_counter/core'

/** Минимальная длина сегмента в метрах: короче — слишком короткая часть. */
export const MIN_SEGMENT_LENGTH_METERS = 1
/** Допуск коллинеарности в метрах. */
export const COLLINEAR_TOLERANCE_METERS = 0.01
const SAME_POINT_EPS = 1e-12
const ORIENT_EPS = 1e-14
const EARTH_RADIUS_METERS = 6_371_008.8

export type GeometryIssueCode =
  | 'UNCLOSED_RING'
  | 'ZERO_LENGTH_SEGMENT'
  | 'DUPLICATE_VERTEX'
  | 'COLLINEAR_VERTEX'
  | 'SELF_INTERSECTION'
  | 'SHORT_SEGMENT'
  | 'OVER_LIMIT'
  | 'CANNOT_SPLIT'

export type GeometryIssue = {
  code: GeometryIssueCode
  /** Сколько раз замечание встретилось у объекта. */
  count: number
  /** Первый индекс вершины или сегмента, к которому относится замечание. */
  index?: number
}

export type GeometryValidationSplit = {
  partCount: number
  partVertexCounts: number[]
}

export type GeometryValidationObject = {
  id: string
  label: string
  /** Число вершин в исходном пути до разбиения. */
  vertexCount: number
  /** Наибольшее число вершин среди итоговых частей. */
  maxPartVertexCount: number
  closed: boolean
  issues: GeometryIssue[]
  split?: GeometryValidationSplit
  /** Объект исключён из загрузки: разбить без новых координат не удалось. */
  blocked?: boolean
}

export type GeometryValidationReport = {
  /** Все объекты файла: интерфейс показывает проблемные, отчёт — все. */
  objects: GeometryValidationObject[]
  issueObjectCount: number
  splitObjectCount: number
  blockedObjectCount: number
  overLimitObjectCount: number
  vertexCountBefore: number
  vertexCountAfter: number
}

export type PathValidationOptions = {
  closed: boolean
  /** Замечания, найденные при извлечении геометрии (например, незамкнутое кольцо). */
  extraIssues?: readonly GeometryIssue[]
}

export type PathValidationResult = {
  closed: boolean
  vertexCount: number
  issues: GeometryIssue[]
}

const ISSUE_ORDER: GeometryIssueCode[] = [
  'UNCLOSED_RING',
  'ZERO_LENGTH_SEGMENT',
  'DUPLICATE_VERTEX',
  'COLLINEAR_VERTEX',
  'SELF_INTERSECTION',
  'SHORT_SEGMENT',
  'OVER_LIMIT',
  'CANNOT_SPLIT',
]

export const isSamePoint = (left: number[], right: number[], eps = SAME_POINT_EPS): boolean =>
  Math.abs(Number(left[0]) - Number(right[0])) <= eps &&
  Math.abs(Number(left[1]) - Number(right[1])) <= eps

/** Замкнутое кольцо: первая и последняя точки совпадают. */
export const isClosedPath = (coords: readonly number[][]): boolean =>
  coords.length > 3 && isSamePoint(coords[0], coords[coords.length - 1])

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180

/** Длина отрезка между двумя географическими точками в метрах. */
export const segmentLengthMeters = (from: number[], to: number[]): number => {
  const lat1 = toRadians(Number(from[1]))
  const lat2 = toRadians(Number(to[1]))
  const deltaLat = lat2 - lat1
  const deltaLon = toRadians(Number(to[0]) - Number(from[0]))
  const haversine =
    Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(haversine)))
}

const cross = (a: number[], b: number[], c: number[]): number =>
  (Number(b[0]) - Number(a[0])) * (Number(c[1]) - Number(a[1])) -
  (Number(b[1]) - Number(a[1])) * (Number(c[0]) - Number(a[0]))

const orientSign = (value: number): number => {
  if (Math.abs(value) <= ORIENT_EPS) return 0
  return value > 0 ? 1 : -1
}

const isPointOnSegment = (point: number[], start: number[], end: number[]): boolean => {
  const minX = Math.min(Number(start[0]), Number(end[0])) - SAME_POINT_EPS
  const maxX = Math.max(Number(start[0]), Number(end[0])) + SAME_POINT_EPS
  const minY = Math.min(Number(start[1]), Number(end[1])) - SAME_POINT_EPS
  const maxY = Math.max(Number(start[1]), Number(end[1])) + SAME_POINT_EPS
  return (
    Number(point[0]) >= minX &&
    Number(point[0]) <= maxX &&
    Number(point[1]) >= minY &&
    Number(point[1]) <= maxY
  )
}

/** Отрезки пересекаются или касаются, включая коллинеарное наложение. */
export const segmentsIntersect = (a: number[], b: number[], c: number[], d: number[]): boolean => {
  const o1 = orientSign(cross(a, b, c))
  const o2 = orientSign(cross(a, b, d))
  const o3 = orientSign(cross(c, d, a))
  const o4 = orientSign(cross(c, d, b))

  if (o1 * o2 < 0 && o3 * o4 < 0) return true
  if (o1 === 0 && isPointOnSegment(c, a, b)) return true
  if (o2 === 0 && isPointOnSegment(d, a, b)) return true
  if (o3 === 0 && isPointOnSegment(a, c, d)) return true
  if (o4 === 0 && isPointOnSegment(b, c, d)) return true
  return false
}

/** Точка строго внутри кольца (алгоритм лучей). */
export const isPointInRing = (point: number[], ring: readonly number[][]): boolean => {
  let inside = false
  const length = ring.length
  for (let index = 0, previous = length - 1; index < length; previous = index, index += 1) {
    const currentPoint = ring[index]
    const previousPoint = ring[previous]
    const currentY = Number(currentPoint[1])
    const previousY = Number(previousPoint[1])
    const pointY = Number(point[1])
    if (currentY > pointY === previousY > pointY) continue
    const intersectionX =
      ((Number(previousPoint[0]) - Number(currentPoint[0])) * (pointY - currentY)) /
        (previousY - currentY) +
      Number(currentPoint[0])
    if (Number(point[0]) < intersectionX) inside = !inside
  }
  return inside
}

const distancePointToLineMeters = (point: number[], start: number[], end: number[]): number => {
  const latitude = toRadians(Number(point[1]))
  const lonFactor = Math.max(Math.cos(latitude), 0.01)
  const metersPerDegreeLat = 110_540
  const metersPerDegreeLon = 111_320 * lonFactor
  const px = Number(point[0]) * metersPerDegreeLon
  const py = Number(point[1]) * metersPerDegreeLat
  const ax = Number(start[0]) * metersPerDegreeLon
  const ay = Number(start[1]) * metersPerDegreeLat
  const bx = Number(end[0]) * metersPerDegreeLon
  const by = Number(end[1]) * metersPerDegreeLat
  const dx = bx - ax
  const dy = by - ay
  const length = Math.hypot(dx, dy)
  if (length === 0) return Math.hypot(px - ax, py - ay)
  return Math.abs(dx * (py - ay) - dy * (px - ax)) / length
}

const isBetweenOnLine = (prev: number[], current: number[], next: number[]): boolean => {
  const dot =
    (Number(current[0]) - Number(prev[0])) * (Number(current[0]) - Number(next[0])) +
    (Number(current[1]) - Number(prev[1])) * (Number(current[1]) - Number(next[1]))
  return dot <= 0
}

const countSelfIntersections = (coords: readonly number[][], closed: boolean): number => {
  const vertexCount = closed ? coords.length - 1 : coords.length
  if (vertexCount < 4) return 0

  const edges: Array<[number[], number[]]> = []
  const pushEdge = (from: number[], to: number[]): void => {
    if (!isSamePoint(from, to)) edges.push([from, to])
  }
  if (closed) {
    for (let index = 0; index < vertexCount; index += 1) {
      pushEdge(coords[index], coords[(index + 1) % vertexCount])
    }
  } else {
    for (let index = 0; index < vertexCount - 1; index += 1) {
      pushEdge(coords[index], coords[index + 1])
    }
  }

  let count = 0
  for (let first = 0; first < edges.length; first += 1) {
    const [a, b] = edges[first]
    for (let second = first + 1; second < edges.length; second += 1) {
      if (closed) {
        if (second === first + 1) continue
        if (first === 0 && second === edges.length - 1) continue
      } else if (second === first + 1) {
        continue
      }
      const [c, d] = edges[second]
      if (segmentsIntersect(a, b, c, d)) count += 1
    }
  }
  return count
}

export const hasSelfIntersection = (coords: readonly number[][], closed: boolean): boolean =>
  countSelfIntersections(coords, closed) > 0

type IssueAccumulator = Map<GeometryIssueCode, GeometryIssue>

const addIssue = (
  issues: IssueAccumulator,
  code: GeometryIssueCode,
  index?: number,
  count = 1,
): void => {
  const existing = issues.get(code)
  if (existing) {
    existing.count += count
    if (existing.index === undefined && index !== undefined) existing.index = index
    return
  }
  issues.set(code, index === undefined ? { code, count } : { code, count, index })
}

const sortIssues = (issues: IssueAccumulator): GeometryIssue[] => {
  return ISSUE_ORDER.flatMap((code) => {
    const issue = issues.get(code)
    return issue ? [issue] : []
  })
}

/**
 * Проверяет путь геометрии и возвращает замечания, ничего не удаляя и не
 * добавляя в исходные вершины. Замечания нужны для отчёта и предупреждений.
 */
export const validatePath = (
  coords: readonly number[][],
  options: PathValidationOptions,
): PathValidationResult => {
  const issues: IssueAccumulator = new Map()
  for (const issue of options.extraIssues ?? []) {
    addIssue(issues, issue.code, issue.index, issue.count)
  }

  const vertexCount = coords.length
  const closed = options.closed
  const uniqueVertexCount = closed ? Math.max(0, vertexCount - 1) : vertexCount

  for (let index = 0; index < vertexCount - 1; index += 1) {
    const from = coords[index]
    const to = coords[index + 1]
    if (isSamePoint(from, to)) {
      addIssue(issues, 'ZERO_LENGTH_SEGMENT', index)
      continue
    }
    if (segmentLengthMeters(from, to) < MIN_SEGMENT_LENGTH_METERS) {
      addIssue(issues, 'SHORT_SEGMENT', index)
    }
  }

  const seen = new Map<string, number>()
  for (let index = 0; index < uniqueVertexCount; index += 1) {
    const point = coords[index]
    const key = `${Number(point[0])},${Number(point[1])}`
    const firstIndex = seen.get(key)
    if (firstIndex === undefined) {
      seen.set(key, index)
    } else {
      addIssue(issues, 'DUPLICATE_VERTEX', index)
    }
  }

  if (uniqueVertexCount >= 3) {
    for (let index = 0; index < uniqueVertexCount; index += 1) {
      if (!closed && (index === 0 || index === uniqueVertexCount - 1)) continue
      const prev = coords[(index - 1 + uniqueVertexCount) % uniqueVertexCount]
      const current = coords[index]
      const next = coords[(index + 1) % uniqueVertexCount]
      if (isSamePoint(prev, current) || isSamePoint(current, next)) continue
      if (
        isBetweenOnLine(prev, current, next) &&
        distancePointToLineMeters(current, prev, next) <= COLLINEAR_TOLERANCE_METERS
      ) {
        addIssue(issues, 'COLLINEAR_VERTEX', index)
      }
    }
  }

  const intersections = countSelfIntersections(coords, closed)
  if (intersections > 0) {
    addIssue(issues, 'SELF_INTERSECTION', undefined, intersections)
  }

  if (vertexCount > MAX_POINTS_LIMIT) {
    addIssue(issues, 'OVER_LIMIT', undefined, 1)
  }

  return { closed, vertexCount, issues: sortIssues(issues) }
}
