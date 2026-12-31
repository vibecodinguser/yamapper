import type { Feature, FeatureCollection, Geometry, Position } from 'geojson'
import type { ExportGeometryFeature, ExportObjectData } from './source'

export type ObjectExportFormat = 'geojson' | 'kml' | 'gpx'

export const OBJECT_EXPORT_MIME_TYPES: Record<ObjectExportFormat, string> = {
  geojson: 'application/geo+json',
  kml: 'application/vnd.google-earth.kml+xml',
  gpx: 'application/gpx+xml',
}

export const OBJECT_EXPORT_EXTENSIONS: Record<ObjectExportFormat, string> = {
  geojson: 'geojson',
  kml: 'kml',
  gpx: 'gpx',
}

export const sanitizeFileNamePart = (value: string): string =>
  value
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80)

const escapeXmlText = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const formatCoordinate = (coordinate: Position): string => `${coordinate[0]},${coordinate[1]}`
const formatKmlCoordinates = (coordinates: readonly Position[]): string =>
  coordinates.map(formatCoordinate).join(' ')
const formatGpxPoint = (tag: 'wpt' | 'trkpt', coordinate: Position): string =>
  `<${tag} lat="${coordinate[1]}" lon="${coordinate[0]}"/>`

const buildKmlPolygon = (rings: Position[][]): string => {
  const [outer, ...inner] = rings
  if (!outer || outer.length === 0) return ''
  const innerXml = inner
    .filter((ring) => ring.length > 0)
    .map(
      (ring) =>
        `<innerBoundaryIs><LinearRing><coordinates>${formatKmlCoordinates(ring)}</coordinates></LinearRing></innerBoundaryIs>`,
    )
    .join('')
  return `<Polygon><outerBoundaryIs><LinearRing><coordinates>${formatKmlCoordinates(outer)}</coordinates></LinearRing></outerBoundaryIs>${innerXml}</Polygon>`
}

const geometryToKml = (geometry: Geometry): string => {
  switch (geometry.type) {
    case 'Point':
      return `<Point><coordinates>${formatCoordinate(geometry.coordinates)}</coordinates></Point>`
    case 'MultiPoint':
      return `<MultiGeometry>${geometry.coordinates.map((point) => geometryToKml({ type: 'Point', coordinates: point })).join('')}</MultiGeometry>`
    case 'LineString':
      return `<LineString><tessellate>1</tessellate><coordinates>${formatKmlCoordinates(geometry.coordinates)}</coordinates></LineString>`
    case 'MultiLineString':
      return `<MultiGeometry>${geometry.coordinates.map((line) => geometryToKml({ type: 'LineString', coordinates: line })).join('')}</MultiGeometry>`
    case 'Polygon':
      return buildKmlPolygon(geometry.coordinates)
    case 'MultiPolygon':
      return `<MultiGeometry>${geometry.coordinates.map((polygon) => buildKmlPolygon(polygon)).join('')}</MultiGeometry>`
    case 'GeometryCollection':
      return `<MultiGeometry>${geometry.geometries.map((item) => geometryToKml(item)).join('')}</MultiGeometry>`
    default:
      return ''
  }
}

const buildKmlExtendedData = (categoryId: string | null, unnamed: boolean): string => {
  const entries: string[] = []
  if (unnamed) {
    // Явно пустое имя: при импорте такой объект не получает название файла.
    entries.push('<Data name="name"><value></value></Data>')
  }
  if (categoryId) {
    entries.push(`<Data name="categoryId"><value>${escapeXmlText(categoryId)}</value></Data>`)
  }
  return entries.length > 0 ? `<ExtendedData>${entries.join('')}</ExtendedData>` : ''
}

const serializeKml = (
  features: readonly ExportGeometryFeature[],
  collectionName?: string,
): string => {
  const placemarks = features
    .map(({ name, categoryId, geometry }) => {
      const title = name ? `<name>${escapeXmlText(name)}</name>` : ''
      const extendedData = buildKmlExtendedData(categoryId, name === null)
      return `<Placemark>${title}${extendedData}${geometryToKml(geometry)}</Placemark>`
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

type GpxCollector = {
  points: Position[]
  tracks: Position[][]
}

const collectGpx = (geometry: Geometry, target: GpxCollector): void => {
  switch (geometry.type) {
    case 'Point':
      target.points.push(geometry.coordinates)
      break
    case 'MultiPoint':
      target.points.push(...geometry.coordinates)
      break
    case 'LineString':
      if (geometry.coordinates.length > 0) target.tracks.push(geometry.coordinates)
      break
    case 'MultiLineString':
      for (const line of geometry.coordinates) {
        if (line.length > 0) target.tracks.push(line)
      }
      break
    case 'Polygon':
      for (const ring of geometry.coordinates) {
        if (ring.length > 0) target.tracks.push(ring)
      }
      break
    case 'MultiPolygon':
      for (const polygon of geometry.coordinates) {
        for (const ring of polygon) {
          if (ring.length > 0) target.tracks.push(ring)
        }
      }
      break
    case 'GeometryCollection':
      for (const item of geometry.geometries) collectGpx(item, target)
      break
    default:
      break
  }
}

const buildGpxAttributes = (name: string | null, categoryId: string | null): string => {
  // Пробел вместо пустого <name/>: togeojson отбрасывает пустой тег, а с
  // пробелом ключ name сохраняется и импорт не подставляет имя файла.
  const title = name ? `<name>${escapeXmlText(name)}</name>` : '<name> </name>'
  const category = categoryId ? `<type>${escapeXmlText(categoryId)}</type>` : ''
  return `${title}${category}`
}

const serializeGpx = (
  features: readonly ExportGeometryFeature[],
  collectionName?: string,
): string => {
  const points: string[] = []
  const tracks: string[] = []
  for (const feature of features) {
    const collector: GpxCollector = { points: [], tracks: [] }
    collectGpx(feature.geometry, collector)
    const attributes = buildGpxAttributes(feature.name, feature.categoryId)
    for (const coordinate of collector.points) {
      const body = attributes
        ? `<wpt lat="${coordinate[1]}" lon="${coordinate[0]}">${attributes}</wpt>`
        : `<wpt lat="${coordinate[1]}" lon="${coordinate[0]}"/>`
      points.push(body)
    }
    for (const line of collector.tracks) {
      const segment = line.map((coordinate) => formatGpxPoint('trkpt', coordinate)).join('')
      tracks.push(`<trk>${attributes}<trkseg>${segment}</trkseg></trk>`)
    }
  }

  const metadataName = collectionName
    ? `<metadata><name>${escapeXmlText(collectionName)}</name></metadata>\n  `
    : ''
  const entries = [points.join('\n  '), tracks.join('\n  ')].filter(Boolean).join('\n  ')

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="YaMapper" xmlns="http://www.topografix.com/GPX/1/1">
  ${metadataName}${entries}
</gpx>
`
}

const buildGeoJsonProperties = ({
  name,
  categoryId,
}: {
  name: string | null
  categoryId: string | null
}): Record<string, string> | null => {
  const properties: Record<string, string> = { name: name ?? '' }
  if (categoryId) properties.categoryId = categoryId
  return properties
}

export const toObjectGeoJsonFeatureCollection = (object: ExportObjectData): FeatureCollection => ({
  type: 'FeatureCollection',
  features: object.features.map<Feature>(({ name, categoryId, geometry }) => ({
    type: 'Feature',
    geometry,
    properties: buildGeoJsonProperties({ name, categoryId }),
  })),
})

/** Готовит файл выбранного объекта в одном из форматов. */
export const exportObjectToText = (
  object: ExportObjectData,
  format: ObjectExportFormat,
): string | null => {
  if (object.features.length === 0) return null
  switch (format) {
    case 'kml':
      return serializeKml(object.features, object.title ?? undefined)
    case 'gpx':
      return serializeGpx(object.features, object.title ?? undefined)
    default:
      return JSON.stringify(toObjectGeoJsonFeatureCollection(object), null, 2)
  }
}

/** Имя файла выбранного объекта: `yamapper-object-<id>[-<название>].<формат>`. */
export const buildObjectExportFileName = ({
  id,
  title,
  format,
}: {
  id: string
  title?: string | null
  format: ObjectExportFormat
}): string => {
  const safeId = sanitizeFileNamePart(id) || 'object'
  const safeTitle = sanitizeFileNamePart(title ?? '')
  const suffix = safeTitle ? `-${safeTitle}` : ''
  return `yamapper-object-${safeId}${suffix}.${OBJECT_EXPORT_EXTENSIONS[format]}`
}
