import type { GeometryValidationReport } from '@/lib/geometry_validation'
import type { ProcessResult } from '@/lib/nmap_index'
import { MAX_POINTS_LIMIT } from '@/lib/point_counter/core'

export type UploadPreviewBounds = {
  minLon: number
  minLat: number
  maxLon: number
  maxLat: number
}

export type UploadPreviewOverLimitObject = {
  id: string
  /** Название объекта из точки/примеси — то, что увидит пользователь в Блокноте. */
  label: string
  vertexCount: number
}

export type UploadPreviewAttribute = {
  key: string
  count: number
}

export type UploadFilePreview = {
  objectCount: number
  vertexCount: number
  bounds: UploadPreviewBounds | null
  maxVertexCount: number
  overLimitObjects: UploadPreviewOverLimitObject[]
  ignoredAttributes: UploadPreviewAttribute[]
  /** Отчёт проверки геометрии и разбиения объектов >500 вершин. */
  validation?: GeometryValidationReport
}

export type UploadPreviewPoint = {
  x: number
  y: number
}

export type UploadPreviewShape = {
  id: string
  points: UploadPreviewPoint[]
  closed: boolean
}

const PREVIEW_SIZE = 100
const PREVIEW_PADDING = 6
const MAX_PREVIEW_POINTS_PER_SHAPE = 64
const MAX_PREVIEW_SHAPES = 60

const compareText = (a: string, b: string): number => {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

const extendBounds = (
  bounds: UploadPreviewBounds | null,
  lon: number,
  lat: number,
): UploadPreviewBounds | null => {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return bounds
  if (!bounds) {
    return { minLon: lon, minLat: lat, maxLon: lon, maxLat: lat }
  }
  return {
    minLon: Math.min(bounds.minLon, lon),
    minLat: Math.min(bounds.minLat, lat),
    maxLon: Math.max(bounds.maxLon, lon),
    maxLat: Math.max(bounds.maxLat, lat),
  }
}

const sortOverLimitObjects = (
  objects: UploadPreviewOverLimitObject[],
): UploadPreviewOverLimitObject[] => {
  return [...objects].sort(
    (a, b) =>
      b.vertexCount - a.vertexCount || compareText(a.label, b.label) || compareText(a.id, b.id),
  )
}

const sortAttributes = (attributes: UploadPreviewAttribute[]): UploadPreviewAttribute[] => {
  return [...attributes].sort((a, b) => b.count - a.count || compareText(a.key, b.key))
}

/**
 * Сводка по результату конвертации для предпросмотра загрузки.
 *
 * Считается локально по данным, которые уже получил конвертер, и не ходит на
 * Яндекс.Диск. Объект Блокнота — это путь из `paths`; лимит 500 вершин
 * проверяется для каждого пути отдельно.
 */
export const summarizeProcessResult = (result: ProcessResult): UploadFilePreview => {
  let vertexCount = 0
  let maxVertexCount = 0
  let bounds: UploadPreviewBounds | null = null
  const overLimitObjects: UploadPreviewOverLimitObject[] = []
  const paths = Object.entries(result.paths ?? {})
  const validation = result.validation

  for (const [id, coords] of paths) {
    const pathVertexCount = Array.isArray(coords) ? coords.length : 0
    vertexCount += pathVertexCount
    if (pathVertexCount > maxVertexCount) {
      maxVertexCount = pathVertexCount
    }
    if (!validation && pathVertexCount > MAX_POINTS_LIMIT) {
      const description = result.points?.[id]?.desc
      const label =
        typeof description === 'string' && description.trim().length > 0 ? description.trim() : id
      overLimitObjects.push({ id, label, vertexCount: pathVertexCount })
    }
    if (Array.isArray(coords)) {
      for (const point of coords) {
        if (Array.isArray(point) && point.length >= 2) {
          bounds = extendBounds(bounds, Number(point[0]), Number(point[1]))
        }
      }
    }
  }

  if (validation) {
    for (const object of validation.objects) {
      if (object.vertexCount > MAX_POINTS_LIMIT) {
        overLimitObjects.push({
          id: object.id,
          label: object.label,
          vertexCount: object.vertexCount,
        })
      }
    }
  }

  for (const point of Object.values(result.points ?? {})) {
    const coords = point?.coords
    if (Array.isArray(coords) && coords.length >= 2) {
      bounds = extendBounds(bounds, Number(coords[0]), Number(coords[1]))
    }
  }

  return {
    objectCount: paths.length,
    vertexCount,
    bounds,
    maxVertexCount,
    overLimitObjects: sortOverLimitObjects(overLimitObjects),
    ignoredAttributes: sortAttributes(
      Object.entries(result.ignoredAttributes ?? {}).map(([key, count]) => ({ key, count })),
    ),
    ...(validation ? { validation } : {}),
  }
}

/** Границы в формате «широта, долгота — широта, долгота» (SW — NE). */
export const formatPreviewBounds = (bounds: UploadPreviewBounds): string => {
  const format = (value: number): string => value.toFixed(5)
  return `${format(bounds.minLat)}, ${format(bounds.minLon)} — ${format(bounds.maxLat)}, ${format(bounds.maxLon)}`
}

export const formatPreviewAttributes = (attributes: UploadPreviewAttribute[]): string => {
  return attributes.map((attribute) => `${attribute.key} (${attribute.count})`).join(', ')
}

const samplePath = (items: UploadPreviewPoint[], maxPoints: number): UploadPreviewPoint[] => {
  if (items.length <= maxPoints) return items
  const sampled: UploadPreviewPoint[] = []
  const lastIndex = items.length - 1
  for (let index = 0; index < maxPoints; index += 1) {
    const sourceIndex = Math.round((lastIndex * index) / (maxPoints - 1))
    sampled.push(items[sourceIndex])
  }
  return sampled
}

/**
 * Проекция геометрии в квадрат мини-превью (100×100, с отступами).
 * Долгота масштабируется по cos(широты), чтобы контуры не растягивались.
 */
export const buildUploadPreviewShapes = (
  result: ProcessResult,
  bounds: UploadPreviewBounds | null,
): UploadPreviewShape[] => {
  if (!bounds) return []

  const available = PREVIEW_SIZE - PREVIEW_PADDING * 2
  const midLat = (bounds.minLat + bounds.maxLat) / 2
  const lonFactor = Math.max(Math.cos((midLat * Math.PI) / 180), 0.01)
  const lonSpan = (bounds.maxLon - bounds.minLon) * lonFactor
  const latSpan = bounds.maxLat - bounds.minLat
  const maxSpan = Math.max(lonSpan, latSpan)
  const scale = maxSpan > 0 ? available / maxSpan : 0
  const offsetX = PREVIEW_PADDING + (available - lonSpan * scale) / 2
  const offsetY = PREVIEW_PADDING + (available - latSpan * scale) / 2

  const project = (lon: number, lat: number): UploadPreviewPoint => ({
    x: offsetX + (lon - bounds.minLon) * lonFactor * scale,
    y: offsetY + (bounds.maxLat - lat) * scale,
  })

  const shapes: UploadPreviewShape[] = []
  for (const [id, coords] of Object.entries(result.paths ?? {})) {
    if (shapes.length >= MAX_PREVIEW_SHAPES) break
    if (!Array.isArray(coords) || coords.length === 0) continue

    const valid: Array<[number, number]> = []
    for (const point of coords) {
      if (!Array.isArray(point) || point.length < 2) continue
      const lon = Number(point[0])
      const lat = Number(point[1])
      if (Number.isFinite(lon) && Number.isFinite(lat)) {
        valid.push([lon, lat])
      }
    }
    if (valid.length === 0) continue

    const first = valid[0]
    const last = valid[valid.length - 1]
    const closed = valid.length > 1 && first[0] === last[0] && first[1] === last[1]
    const points = samplePath(
      valid.map(([lon, lat]) => project(lon, lat)),
      MAX_PREVIEW_POINTS_PER_SHAPE,
    )
    shapes.push({ id, points, closed })
  }

  return shapes
}

/** SVG-команда для линии по точкам мини-превью. */
export const buildPreviewShapePath = (shape: UploadPreviewShape): string => {
  const points = shape.points
  if (points.length === 0) return ''
  const [first, ...rest] = points
  const parts = [`M ${first.x.toFixed(2)} ${first.y.toFixed(2)}`]
  for (const point of rest) {
    parts.push(`L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
  }
  if (shape.closed) {
    parts.push('Z')
  }
  return parts.join(' ')
}
