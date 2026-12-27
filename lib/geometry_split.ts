import { MAX_POINTS_LIMIT } from '@/lib/point_counter/core'
import {
  hasSelfIntersection,
  isClosedPath,
  isPointInRing,
  isSamePoint,
  segmentsIntersect,
} from './geometry_validation'

const MIN_RING_AREA = 1e-20
const ORIENT_EPS = 1e-12
const BALANCED_OFFSETS = 8

const cross = (a: number[], b: number[], c: number[]): number =>
  (Number(b[0]) - Number(a[0])) * (Number(c[1]) - Number(a[1])) -
  (Number(b[1]) - Number(a[1])) * (Number(c[0]) - Number(a[0]))

const isPointOnSegment = (point: number[], start: number[], end: number[]): boolean => {
  if (Math.abs(cross(start, end, point)) > ORIENT_EPS) return false
  const minX = Math.min(Number(start[0]), Number(end[0])) - ORIENT_EPS
  const maxX = Math.max(Number(start[0]), Number(end[0])) + ORIENT_EPS
  const minY = Math.min(Number(start[1]), Number(end[1])) - ORIENT_EPS
  const maxY = Math.max(Number(start[1]), Number(end[1])) + ORIENT_EPS
  return (
    Number(point[0]) >= minX &&
    Number(point[0]) <= maxX &&
    Number(point[1]) >= minY &&
    Number(point[1]) <= maxY
  )
}

const ringArea = (ring: readonly number[][]): number => {
  let sum = 0
  const vertexCount = isClosedPath(ring) ? ring.length - 1 : ring.length
  for (let index = 0; index < vertexCount; index += 1) {
    const current = ring[index]
    const next = ring[(index + 1) % vertexCount]
    sum += Number(current[0]) * Number(next[1]) - Number(next[0]) * Number(current[1])
  }
  return Math.abs(sum) / 2
}

const buildSplitParts = (
  ring: readonly number[][],
  start: number,
  end: number,
): [number[][], number[][]] | null => {
  const vertexCount = ring.length
  const forward = (end - start + vertexCount) % vertexCount
  if (forward < 2 || forward > vertexCount - 2) return null

  const firstUnique: number[][] = []
  for (let step = 0; step <= forward; step += 1) {
    firstUnique.push(ring[(start + step) % vertexCount])
  }
  const secondUnique: number[][] = []
  for (let step = 0; step <= vertexCount - forward; step += 1) {
    secondUnique.push(ring[(end + step) % vertexCount])
  }
  if (firstUnique.length < 3 || secondUnique.length < 3) return null

  const first = [...firstUnique, [...firstUnique[0]]]
  const second = [...secondUnique, [...secondUnique[0]]]
  if (ringArea(first) <= MIN_RING_AREA || ringArea(second) <= MIN_RING_AREA) return null
  return [first, second]
}

/**
 * Проверяет диагональ между существующими вершинами кольца и возвращает две
 * части. Диагональ не должна пересекать стороны и проходить вне контура;
 * новых координат не создаётся — только переиспользуются вершины.
 */
const trySplitAtDiagonal = (
  ring: readonly number[][],
  start: number,
  end: number,
): [number[][], number[][]] | null => {
  const vertexCount = ring.length
  const forward = (end - start + vertexCount) % vertexCount
  if (forward < 2 || forward > vertexCount - 2) return null

  const startPoint = ring[start]
  const endPoint = ring[end]
  if (isSamePoint(startPoint, endPoint)) return null

  for (let index = 0; index < vertexCount; index += 1) {
    const nextIndex = (index + 1) % vertexCount
    const edgeStart = ring[index]
    const edgeEnd = ring[nextIndex]
    if (isSamePoint(edgeStart, edgeEnd)) continue

    const incident = index === start || nextIndex === start || index === end || nextIndex === end
    if (incident) {
      const other =
        index === start || nextIndex === start
          ? index === start
            ? edgeEnd
            : edgeStart
          : index === end
            ? edgeEnd
            : edgeStart
      if (!isSamePoint(other, startPoint) && !isSamePoint(other, endPoint)) {
        if (isPointOnSegment(other, startPoint, endPoint)) return null
      }
      continue
    }

    if (segmentsIntersect(startPoint, endPoint, edgeStart, edgeEnd)) return null
  }

  const midpoint = [
    (Number(startPoint[0]) + Number(endPoint[0])) / 2,
    (Number(startPoint[1]) + Number(endPoint[1])) / 2,
  ]
  if (!isPointInRing(midpoint, ring)) return null

  return buildSplitParts(ring, start, end)
}

const buildBalancedDeltas = (vertexCount: number): number[] => {
  const desired = Math.floor(vertexCount / 2)
  const deltas: number[] = []
  const seen = new Set<number>()
  const add = (delta: number): void => {
    if (delta < 2 || delta > vertexCount - 2 || seen.has(delta)) return
    seen.add(delta)
    deltas.push(delta)
  }
  for (let offset = 0; offset <= BALANCED_OFFSETS; offset += 1) {
    add(desired + offset)
    if (offset > 0) add(desired - offset)
  }
  return deltas
}

const findRingSplit = (ring: readonly number[][]): [number[][], number[][]] | null => {
  const vertexCount = ring.length
  if (vertexCount < 3) return null

  const balancedDeltas = buildBalancedDeltas(vertexCount)
  for (const delta of balancedDeltas) {
    for (let start = 0; start < vertexCount; start += 1) {
      const parts = trySplitAtDiagonal(ring, start, (start + delta) % vertexCount)
      if (parts) return parts
    }
  }

  const tried = new Set(balancedDeltas)
  for (let start = 0; start < vertexCount; start += 1) {
    for (let delta = 2; delta <= vertexCount - 2; delta += 1) {
      if (tried.has(delta)) continue
      const parts = trySplitAtDiagonal(ring, start, (start + delta) % vertexCount)
      if (parts) return parts
    }
  }
  return null
}

/** Делит открытую линию на части не длиннее лимита, сохраняя все вершины. */
export const splitLineIntoParts = (
  coords: readonly number[][],
  limit = MAX_POINTS_LIMIT,
): number[][][] => {
  if (coords.length <= limit || limit < 2) return [coords.map((point) => point)]

  const maxStep = limit - 1
  const parts: number[][][] = []
  let start = 0
  while (start < coords.length - 1) {
    const end = Math.min(start + maxStep, coords.length - 1)
    parts.push(coords.slice(start, end + 1))
    start = end
  }
  return parts
}

/**
 * Делит замкнутое кольцо на части не длиннее лимита по диагоналям между
 * существующими вершинами. Возвращает null, если контур битый или разрез
 * невозможен без создания новых координат.
 */
export const splitRingIntoParts = (
  ring: readonly number[][],
  limit = MAX_POINTS_LIMIT,
): number[][][] | null => {
  if (!isClosedPath(ring)) return null
  if (ring.length <= limit) return [ring.map((point) => point)]
  if (hasSelfIntersection(ring, true)) return null

  const pending: number[][][] = [ring.map((point) => point)]
  const result: number[][][] = []
  while (pending.length > 0) {
    const current = pending.pop()
    if (!current) return null
    if (current.length <= limit) {
      result.push(current)
      continue
    }
    const unique = current.slice(0, -1)
    if (unique.length < 3) return null
    const split = findRingSplit(unique)
    if (!split) return null
    const [first, second] = split
    pending.push(second, first)
  }
  return result
}

export type SplitPathResult = {
  closed: boolean
  parts: number[][][]
}

/** Разбивает путь, превышающий лимит, на части без новых координат. */
export const splitPathIntoParts = (
  coords: readonly number[][],
  limit = MAX_POINTS_LIMIT,
): SplitPathResult | null => {
  const closed = isClosedPath(coords)
  if (coords.length <= limit) return { closed, parts: [coords.map((point) => point)] }
  if (closed) {
    const parts = splitRingIntoParts(coords, limit)
    return parts ? { closed: true, parts } : null
  }
  return { closed: false, parts: splitLineIntoParts(coords, limit) }
}
