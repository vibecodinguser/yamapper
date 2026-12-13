import { findTargetSnap } from './geometry'
import type {
  Capability,
  Coordinate,
  GeometryFactory,
  GeometryFactoryConstructor,
  NativeCandidate,
  NativeTracingMap,
  PolygonSnapTarget,
  TracingTarget,
} from './types'

export const buildTracingTargets = (
  pendingTargets: PolygonSnapTarget[],
  geometryFactoryConstructor: GeometryFactoryConstructor | null,
  capability: Capability,
  onFailure: () => void,
): TracingTarget[] => {
  const targets: TracingTarget[] = []
  if (!geometryFactoryConstructor || capability === 'disabled') {
    return targets
  }

  let geometryFactory: GeometryFactory
  try {
    geometryFactory = new geometryFactoryConstructor()
  } catch {
    onFailure()
    return []
  }

  for (const nextTarget of pendingTargets) {
    try {
      const payload = {
        id: nextTarget.id,
        coordinates: nextTarget.coordinates.map(
          ([longitude, latitude]) => [longitude, latitude] as Coordinate,
        ),
      }
      const geometry = geometryFactory.createPolygon([payload.coordinates])
      if (
        !geometry ||
        geometry.getType() !== 'Polygon' ||
        !geometry.isTypeOf('Polygon') ||
        !Array.isArray(geometry.getCoordinates())
      ) {
        continue
      }
      const id = `yamapper:note:${payload.id}`
      const candidate: NativeCandidate = Object.freeze({
        getId: () => id,
        getGeometry: () => geometry,
      })

      let minLongitude = payload.coordinates[0][0]
      let maxLongitude = minLongitude
      let minLatitude = payload.coordinates[0][1]
      let maxLatitude = minLatitude
      for (const [longitude, latitude] of payload.coordinates) {
        if (longitude < minLongitude) minLongitude = longitude
        if (longitude > maxLongitude) maxLongitude = longitude
        if (latitude < minLatitude) minLatitude = latitude
        if (latitude > maxLatitude) maxLatitude = latitude
      }

      targets.push({
        payload,
        geometry,
        candidate,
        bounds: { minLongitude, maxLongitude, minLatitude, maxLatitude },
      })
    } catch {}
  }

  return targets
}

export const findNearestTracingTarget = (
  coordinates: Coordinate,
  targets: TracingTarget[],
  map: NativeTracingMap,
  hotspotWidth: number,
): TracingTarget | null => {
  let nearest: { target: TracingTarget; distance: number } | null = null

  try {
    /*
     * Сначала отсеиваем цели по прямоугольнику: у записи Блокнота бывают сотни
     * полигонов с тысячами вершин, и полный перебор всех рёбер на каждое
     * движение курсора стоил бы сотни миллисекунд. Проекция четырёх углов
     * несравнимо дешевле обхода колец.
     */
    const zoom = map.getZoom()
    const projection = map.options.get('projection')
    const cursorPixels = projection.toGlobalPixels(coordinates, zoom)
    const margin = Number.isFinite(hotspotWidth) ? hotspotWidth : 0

    for (const tracingTarget of targets) {
      const { minLongitude, maxLongitude, minLatitude, maxLatitude } = tracingTarget.bounds
      const cornerA = projection.toGlobalPixels([minLongitude, minLatitude], zoom)
      const cornerB = projection.toGlobalPixels([maxLongitude, maxLatitude], zoom)
      const minX = Math.min(cornerA[0], cornerB[0]) - margin
      const maxX = Math.max(cornerA[0], cornerB[0]) + margin
      const minY = Math.min(cornerA[1], cornerB[1]) - margin
      const maxY = Math.max(cornerA[1], cornerB[1]) + margin
      if (
        cursorPixels[0] < minX ||
        cursorPixels[0] > maxX ||
        cursorPixels[1] < minY ||
        cursorPixels[1] > maxY
      ) {
        continue
      }

      const snap = findTargetSnap(coordinates, tracingTarget.payload.coordinates, map, hotspotWidth)
      if (snap && (!nearest || snap.distance < nearest.distance)) {
        nearest = { target: tracingTarget, distance: snap.distance }
      }
    }
  } catch {
    return null
  }

  return nearest?.target ?? null
}

export const mergeCandidateIfMissing = (
  nativeCandidates: NativeCandidate[],
  nearestTarget: TracingTarget | null,
): NativeCandidate[] => {
  if (
    !nearestTarget ||
    nativeCandidates.some((item) => item.getId() === nearestTarget.candidate.getId())
  ) {
    return nativeCandidates
  }

  return [...nativeCandidates, nearestTarget.candidate]
}
