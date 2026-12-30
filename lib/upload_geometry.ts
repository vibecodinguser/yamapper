import { getPointForGeometry } from '@/lib/geometry'
import { splitPathIntoParts } from '@/lib/geometry_split'
import {
  type GeometryIssue,
  type GeometryValidationObject,
  type GeometryValidationReport,
  isClosedPath,
  validatePath,
} from '@/lib/geometry_validation'
import type { NmapPoint, ProcessResult } from '@/lib/nmap_index'
import { MAX_POINTS_LIMIT } from '@/lib/point_counter/core'

const buildLabel = (id: string, point: NmapPoint | undefined): string => {
  const desc = point?.desc
  if (typeof desc === 'string' && desc.trim().length > 0) return desc.trim()
  return id
}

const buildPartDescription = (
  id: string,
  point: NmapPoint | undefined,
  partIndex: number,
  partCount: number,
): string => `${buildLabel(id, point)} (${partIndex + 1}/${partCount})`

const buildPartPoint = ({
  id,
  point,
  partCoords,
  geomType,
  partIndex,
  partCount,
}: {
  id: string
  point: NmapPoint | undefined
  partCoords: number[][]
  geomType: 'Polygon' | 'LineString'
  partIndex: number
  partCount: number
}): NmapPoint => {
  const coords = getPointForGeometry(geomType, partCoords) ?? [partCoords[0][0], partCoords[0][1]]
  const desc = buildPartDescription(id, point, partIndex, partCount)
  if (point) {
    return { ...point, coords: [coords[0], coords[1]], desc }
  }
  return { coords: [coords[0], coords[1]], desc }
}

const withBlockedIssue = (issues: GeometryIssue[]): GeometryIssue[] => {
  if (issues.some((issue) => issue.code === 'CANNOT_SPLIT')) return issues
  return [...issues, { code: 'CANNOT_SPLIT', count: 1 }]
}

/**
 * Проверяет геометрию результата конвертации и разбивает объекты длиннее
 * лимита 500 вершин без создания новых координат.
 *
 * Все исходные вершины сохраняются. Линии делятся на части с общей граничной
 * вершиной, кольца — по диагоналям между существующими вершинами. Если кольцо
 * разбить нельзя, объект исключается из загрузки и попадает в отчёт с
 * причиной. Отчёт складывается в `result.validation` для предпросмотра.
 */
export const prepareUploadResult = (result: ProcessResult): ProcessResult => {
  if (result.validation) return result

  const sourcePaths = result.paths ?? {}
  const sourcePoints = result.points ?? {}
  const nextPaths: Record<string, number[][]> = {}
  const nextPoints: Record<string, NmapPoint> = {}
  const objects: GeometryValidationObject[] = []
  let vertexCountBefore = 0
  let vertexCountAfter = 0

  for (const [id, coords] of Object.entries(sourcePaths)) {
    const path = Array.isArray(coords) ? coords : []
    const closed = isClosedPath(path)
    const base = validatePath(path, {
      closed,
      extraIssues: result.geometryIssues?.[id],
    })
    const point = sourcePoints[id]
    const label = buildLabel(id, point)
    const overLimit = path.length > MAX_POINTS_LIMIT
    vertexCountBefore += path.length

    if (!overLimit) {
      nextPaths[id] = path
      if (point) nextPoints[id] = point
      vertexCountAfter += path.length
      objects.push({
        id,
        label,
        vertexCount: path.length,
        maxPartVertexCount: path.length,
        closed,
        issues: base.issues,
      })
      continue
    }

    const split = splitPathIntoParts(path, MAX_POINTS_LIMIT)
    if (!split) {
      objects.push({
        id,
        label,
        vertexCount: path.length,
        maxPartVertexCount: path.length,
        closed,
        issues: withBlockedIssue(base.issues),
        blocked: true,
      })
      continue
    }

    const partVertexCounts: number[] = []
    split.parts.forEach((partCoords, partIndex) => {
      const partId = crypto.randomUUID()
      nextPaths[partId] = partCoords
      nextPoints[partId] = buildPartPoint({
        id,
        point,
        partCoords,
        geomType: split.closed ? 'Polygon' : 'LineString',
        partIndex,
        partCount: split.parts.length,
      })
      partVertexCounts.push(partCoords.length)
      vertexCountAfter += partCoords.length
    })

    objects.push({
      id,
      label,
      vertexCount: path.length,
      maxPartVertexCount: Math.max(...partVertexCounts),
      closed,
      issues: base.issues,
      split: {
        partCount: split.parts.length,
        partVertexCounts,
      },
    })
  }

  const validation: GeometryValidationReport = {
    objects,
    // Превышение лимита вершин — не замечание, а повод для разбиения:
    // его показывают счётчики splitObjectCount и blockedObjectCount.
    issueObjectCount: objects.filter((object) =>
      object.issues.some((issue) => issue.code !== 'OVER_LIMIT'),
    ).length,
    splitObjectCount: objects.filter((object) => object.split !== undefined).length,
    blockedObjectCount: objects.filter((object) => object.blocked === true).length,
    overLimitObjectCount: objects.filter((object) => object.vertexCount > MAX_POINTS_LIMIT).length,
    vertexCountBefore,
    vertexCountAfter,
  }

  const { geometryIssues: _geometryIssues, ...rest } = result
  return {
    ...rest,
    paths: nextPaths,
    points: nextPoints,
    validation,
  }
}

export const hasUploadableObjects = (result: ProcessResult): boolean =>
  Object.keys(result.paths ?? {}).length > 0 || Object.keys(result.points ?? {}).length > 0
