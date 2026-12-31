import type { Geometry, Position } from 'geojson'
import type { GeometryIssue } from './geometry_validation'
import type { ProcessResult } from './nmap_index'

const MIN_POLYGON_POINTS = 3
const AREA_TOLERANCE = 0.0000000001

const arePointsEqual = (p1: number[], p2: number[]): boolean => {
  return p1[0] === p2[0] && p1[1] === p2[1]
}

export type ExtractedPath = {
  coords: number[][]
  issues: GeometryIssue[]
}

/**
 * Приводит координаты к числам и при необходимости замыкает кольцо.
 *
 * Исходные вершины не удаляются, в том числе последовательные дубли:
 * замечания о них попадают в отчёт валидатора, а не исправляются молча.
 * Незамкнутое кольцо замыкается существующей первой точкой и отмечается
 * замечанием UNCLOSED_RING.
 */
const normalizeCoords = (coords: Position[], closeRing = false): ExtractedPath => {
  const result: number[][] = []
  const issues: GeometryIssue[] = []
  if (coords.length) {
    for (const coord of coords) {
      result.push([Number(coord[0]), Number(coord[1])])
    }

    if (closeRing) {
      const first = result[0]
      const last = result[result.length - 1]
      if (!arePointsEqual(first, last)) {
        issues.push({ code: 'UNCLOSED_RING', count: 1 })
        if (result.length >= MIN_POLYGON_POINTS) {
          result.push([...first])
        }
      }
    }
  }
  return { coords: result, issues }
}

const polygonCentroid = (coords: number[][]): [number, number] => {
  let area = 0
  let cx = 0
  let cy = 0
  let result: [number, number]

  for (let i = 0; i < coords.length - 1; i += 1) {
    const cross = coords[i][0] * coords[i + 1][1] - coords[i + 1][0] * coords[i][1]
    area += cross
    cx += (coords[i][0] + coords[i + 1][0]) * cross
    cy += (coords[i][1] + coords[i + 1][1]) * cross
  }

  area *= 0.5
  if (Math.abs(area) < AREA_TOLERANCE) {
    result = [coords[0][0], coords[0][1]]
  } else {
    result = [cx / (6 * area), cy / (6 * area)]
  }

  return result
}

export const getPointForGeometry = (
  geomType: string,
  pathCoords: number[][],
): [number, number] | null => {
  let point: [number, number] | null = null

  if (pathCoords.length) {
    if (
      ('Polygon' === geomType || 'MultiPolygon' === geomType) &&
      pathCoords.length >= MIN_POLYGON_POINTS
    ) {
      try {
        point = polygonCentroid(pathCoords)
      } catch {
        point = [pathCoords[0][0], pathCoords[0][1]]
      }
    } else {
      point = [pathCoords[0][0], pathCoords[0][1]]
    }
  }

  return point
}

const validateLine = (line: Position[]): ExtractedPath => normalizeCoords(line)
const validateRing = (ring: Position[]): ExtractedPath => normalizeCoords(ring, true)
const validatePolygon = (polygon: Position[][]): ExtractedPath[] => polygon.map(validateRing)
const convertPointToPath = (point: Position): ExtractedPath => ({
  coords: [[Number(point[0]), Number(point[1])]],
  issues: [],
})

const extractPathsFromSingleGeom = (geom: Geometry): ExtractedPath[] => {
  let paths: ExtractedPath[]
  switch (geom.type) {
    case 'Point':
      paths = [convertPointToPath(geom.coordinates)]
      break
    case 'LineString':
      paths = [validateLine(geom.coordinates)]
      break
    case 'MultiLineString':
      paths = geom.coordinates.map(validateLine)
      break
    case 'Polygon':
      paths = geom.coordinates.map(validateRing)
      break
    case 'MultiPolygon':
      paths = geom.coordinates.flatMap(validatePolygon)
      break
    case 'MultiPoint':
      paths = geom.coordinates.map(convertPointToPath)
      break
    case 'GeometryCollection':
      paths = geom.geometries.flatMap(extractPathsFromSingleGeom)
      break
    default:
      paths = []
      break
  }
  return paths
}

export const extractPathsWithMeta = (geom: Geometry): ExtractedPath[] => {
  return extractPathsFromSingleGeom(geom)
}

export const extractPaths = (geom: Geometry): number[][][] => {
  return extractPathsWithMeta(geom).map((entry) => entry.coords)
}

export const addFeatureToOutput = ({
  output,
  geom,
  featurePaths,
  description,
  pathIssues,
  includePoints = true,
}: {
  output: ProcessResult
  geom: Geometry
  featurePaths: number[][][]
  description: string
  pathIssues?: GeometryIssue[][]
  /** Не создавать точки-якоря: контур остаётся только линией без маркера. */
  includePoints?: boolean
}): string[] => {
  const createdIds: string[] = []
  featurePaths.forEach((pathCoords, index) => {
    if (!pathCoords.length) return
    const sharedUuid = crypto.randomUUID()
    output.paths[sharedUuid] = pathCoords

    const pointCoords = includePoints ? getPointForGeometry(geom.type, pathCoords) : null
    if (pointCoords) {
      output.points[sharedUuid] = {
        coords: pointCoords,
        desc: description,
      }
    }

    const issues = pathIssues?.[index]
    if (issues && issues.length > 0) {
      output.geometryIssues = output.geometryIssues ?? {}
      output.geometryIssues[sharedUuid] = issues
    }
    createdIds.push(sharedUuid)
  })
  return createdIds
}
