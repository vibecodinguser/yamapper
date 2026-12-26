import type { Feature, FeatureCollection, Geometry, Position } from 'geojson'
import type { NmapIndex, NmapPoint } from '@/lib/nmap_index'

export type NotebookExportFormat = 'geojson' | 'kml' | 'gpx'

export type NotebookExportObject = {
  id: string
  name: string | null
  coordinates: number[][]
  geometry: Geometry
}

export type NotebookExportSelection = {
  objectId?: string | null
  title?: string | null
}

const COORDINATE_PAIR_LENGTH = 2
const MIN_RING_VERTICES = 3
const MIN_RING_COORDINATES = 4

const isCoordinate = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.length >= COORDINATE_PAIR_LENGTH &&
  Number.isFinite(Number(value[0])) &&
  Number.isFinite(Number(value[1]))

const normalizeCoordinates = (value: unknown): number[][] => {
  if (!Array.isArray(value)) return []
  return value
    .filter(isCoordinate)
    .map((coordinate) => [Number(coordinate[0]), Number(coordinate[1])])
}

const isSamePoint = (first: number[], second: number[]): boolean =>
  first[0] === second[0] && first[1] === second[1]

const countUniquePoints = (coordinates: number[][]): number => {
  const unique = new Set(coordinates.map(([longitude, latitude]) => `${longitude}:${latitude}`))
  return unique.size
}

const isClosedRing = (coordinates: number[][]): boolean => {
  if (coordinates.length < MIN_RING_COORDINATES) return false
  const first = coordinates[0]
  const last = coordinates[coordinates.length - 1]
  if (!isSamePoint(first, last)) return false
  return countUniquePoints(coordinates.slice(0, -1)) >= MIN_RING_VERTICES
}

const geometryFromCoordinates = (coordinates: number[][]): Geometry | null => {
  if (coordinates.length === 0) return null
  if (coordinates.length === 1) {
    return { type: 'Point', coordinates: coordinates[0] as Position }
  }
  if (isClosedRing(coordinates)) {
    return { type: 'Polygon', coordinates: [coordinates] }
  }
  return { type: 'LineString', coordinates }
}

const readPointName = (point: NmapPoint | undefined): string | null => {
  const name = point?.desc?.trim()
  return name ? name : null
}

const collectObjectIds = (index: NmapIndex): string[] => {
  const ids = new Set<string>()
  for (const id of Object.keys(index.paths ?? {})) ids.add(id)
  for (const id of Object.keys(index.points ?? {})) ids.add(id)
  return Array.from(ids)
}

const buildExportObject = (id: string, index: NmapIndex): NotebookExportObject | null => {
  const pathCoordinates = normalizeCoordinates(index.paths?.[id])
  const point = index.points?.[id]
  const pointCoordinates = point ? normalizeCoordinates([point.coords]) : []
  const coordinates = pathCoordinates.length > 0 ? pathCoordinates : pointCoordinates
  const geometry = geometryFromCoordinates(coordinates)
  if (!geometry) return null

  return {
    id,
    name: readPointName(point),
    coordinates,
    geometry,
  }
}

/** Все объекты записи Блокнота в том порядке, в котором они лежат в index.json. */
export const extractNotebookObjects = (
  index: NmapIndex | null | undefined,
): NotebookExportObject[] => {
  if (!index) return []
  const objects: NotebookExportObject[] = []
  for (const id of collectObjectIds(index)) {
    const object = buildExportObject(id, index)
    if (object) objects.push(object)
  }
  return objects
}

const findObjectIdByTitle = (objects: NotebookExportObject[], title: string): string | null => {
  const trimmedTitle = title.trim()
  if (!trimmedTitle) return null
  const match = objects.find((object) => object.name === trimmedTitle)
  return match?.id ?? null
}

/** Выбирает один объект по id/названию или всю запись, если объект не указан. */
export const selectNotebookObjects = (
  index: NmapIndex | null | undefined,
  selection: NotebookExportSelection = {},
): NotebookExportObject[] => {
  const objects = extractNotebookObjects(index)
  const objectId = selection.objectId?.trim()
  if (!objectId) return objects

  const byId = objects.filter((object) => object.id === objectId)
  if (byId.length > 0) return byId

  const title = selection.title?.trim()
  if (!title) return []
  const matchedId = findObjectIdByTitle(objects, title)
  return matchedId ? objects.filter((object) => object.id === matchedId) : []
}

const buildFeatureProperties = (object: NotebookExportObject): Record<string, string> | null =>
  object.name ? { name: object.name } : null

export const toGeoJsonFeatureCollection = (
  objects: readonly NotebookExportObject[],
): FeatureCollection => ({
  type: 'FeatureCollection',
  features: objects.map<Feature>((object) => ({
    type: 'Feature',
    geometry: object.geometry,
    properties: buildFeatureProperties(object),
  })),
})

export const serializeNotebookGeoJson = (objects: readonly NotebookExportObject[]): string =>
  JSON.stringify(toGeoJsonFeatureCollection(objects), null, 2)

const escapeXmlText = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const formatCoordinate = (coordinate: number[]): string => `${coordinate[0]},${coordinate[1]}`

const formatKmlCoordinates = (coordinates: number[][]): string =>
  coordinates.map(formatCoordinate).join(' ')

const buildKmlGeometry = (object: NotebookExportObject): string => {
  switch (object.geometry.type) {
    case 'Point': {
      const [longitude, latitude] = object.geometry.coordinates
      return `<Point><coordinates>${longitude},${latitude}</coordinates></Point>`
    }
    case 'Polygon': {
      const ring = object.geometry.coordinates[0] ?? []
      return `<Polygon><outerBoundaryIs><LinearRing><coordinates>${formatKmlCoordinates(ring)}</coordinates></LinearRing></outerBoundaryIs></Polygon>`
    }
    case 'LineString':
      return `<LineString><tessellate>1</tessellate><coordinates>${formatKmlCoordinates(object.geometry.coordinates)}</coordinates></LineString>`
    default:
      return ''
  }
}

/** KML с Placemark на каждый объект записи. */
export const serializeNotebookKml = (
  objects: readonly NotebookExportObject[],
  collectionName?: string,
): string => {
  const placemarks = objects
    .map((object) => {
      const name = object.name ? `<name>${escapeXmlText(object.name)}</name>` : ''
      return `<Placemark>${name}${buildKmlGeometry(object)}</Placemark>`
    })
    .join('\n    ')
  const documentName = collectionName ? `<name>${escapeXmlText(collectionName)}</name>` : ''

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    ${documentName}
    ${placemarks}
  </Document>
</kml>
`
}

const formatGpxPoint = (tag: 'wpt' | 'trkpt', coordinate: number[]): string =>
  `<${tag} lat="${coordinate[1]}" lon="${coordinate[0]}"/>`

const buildGpxTrack = (object: NotebookExportObject): string => {
  const name = object.name ? `<name>${escapeXmlText(object.name)}</name>` : ''
  const points = object.coordinates
    .map((coordinate) => formatGpxPoint('trkpt', coordinate))
    .join('')
  return `<trk>${name}<trkseg>${points}</trkseg></trk>`
}

/**
 * GPX 1.1: точечные объекты уходят в `<wpt>`, линии и полигоны — в `<trk>`
 * (замкнутый контур сохраняется замкнутой последовательностью точек).
 */
export const serializeNotebookGpx = (
  objects: readonly NotebookExportObject[],
  collectionName?: string,
): string => {
  const metadataName = collectionName
    ? `<metadata><name>${escapeXmlText(collectionName)}</name></metadata>\n  `
    : ''
  const entries = objects
    .map((object) => {
      if (object.geometry.type === 'Point') {
        const coordinate = object.coordinates[0] ?? [0, 0]
        const name = object.name ? `<name>${escapeXmlText(object.name)}</name>` : ''
        return `<wpt lat="${coordinate[1]}" lon="${coordinate[0]}">${name}</wpt>`
      }
      return buildGpxTrack(object)
    })
    .join('\n  ')

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="YaMapper" xmlns="http://www.topografix.com/GPX/1/1">
  ${metadataName}${entries}
</gpx>
`
}

export const NOTEBOOK_EXPORT_MIME_TYPES: Record<NotebookExportFormat, string> = {
  geojson: 'application/geo+json',
  kml: 'application/vnd.google-earth.kml+xml',
  gpx: 'application/gpx+xml',
}

export const NOTEBOOK_EXPORT_EXTENSIONS: Record<NotebookExportFormat, string> = {
  geojson: 'geojson',
  kml: 'kml',
  gpx: 'gpx',
}

export type ExportNotebookOptions = NotebookExportSelection & {
  format: NotebookExportFormat
  collectionName?: string
}

/** Готовит текст файла выбранного формата. `null` — если в выборке нет объектов. */
export const exportNotebookToText = (
  index: NmapIndex | null | undefined,
  options: ExportNotebookOptions,
): string | null => {
  const objects = selectNotebookObjects(index, options)
  if (objects.length === 0) return null

  switch (options.format) {
    case 'kml':
      return serializeNotebookKml(objects, options.collectionName)
    case 'gpx':
      return serializeNotebookGpx(objects, options.collectionName)
    default:
      return serializeNotebookGeoJson(objects)
  }
}

/** Координаты выбранных объектов построчно: «долгота, широта». */
export const buildNotebookCoordinateText = (
  index: NmapIndex | null | undefined,
  selection: NotebookExportSelection = {},
): string => {
  const objects = selectNotebookObjects(index, selection)
  return objects
    .map((object) =>
      object.coordinates.map((coordinate) => `${coordinate[0]}, ${coordinate[1]}`).join('\n'),
    )
    .join('\n\n')
}

const sanitizeFileNamePart = (value: string): string =>
  value
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80)

/** Имя файла выгрузки: дата записи и, для одного объекта, его название. */
export const buildExportFileName = ({
  date,
  format,
  objectName,
}: {
  date?: string | null
  format: NotebookExportFormat
  objectName?: string | null
}): string => {
  const safeDate = sanitizeFileNamePart(date ?? '') || 'notebook'
  const safeName = sanitizeFileNamePart(objectName ?? '')
  const suffix = safeName ? `-${safeName}` : ''
  return `notebook-${safeDate}${suffix}.${NOTEBOOK_EXPORT_EXTENSIONS[format]}`
}
