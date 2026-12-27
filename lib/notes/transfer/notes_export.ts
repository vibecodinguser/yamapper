import type { Feature, FeatureCollection, Geometry } from 'geojson'
import { formatDateIso } from '@/lib/date_format'
import { circleRing } from '../model/geometry/circle'
import { squareFromCorners } from '../model/geometry/square'
import { resolveNoteStyle } from '../model/style_resolution'
import type { LonLat, Note, NoteGeometry, NoteGroup } from '../model/types'
import type {
  ExportedGroup,
  ExportedNote,
  NotesCollectionMetadata,
  NotesExportData,
  NotesTransferFormat,
  NotesTransferMimeTypes,
  NoteTransferMetadata,
} from './types'

export const NOTES_TRANSFER_EXTENSIONS: Record<NotesTransferFormat, string> = {
  geojson: 'geojson',
  kml: 'kml',
  gpx: 'gpx',
  csv: 'csv',
}

export const NOTES_TRANSFER_MIME_TYPES: NotesTransferMimeTypes = {
  geojson: 'application/geo+json',
  kml: 'application/vnd.google-earth.kml+xml',
  gpx: 'application/gpx+xml',
  csv: 'text/csv',
}

export const NOTES_TRANSFER_ACCEPT =
  '.geojson,.json,.kml,.gpx,.csv,application/geo+json,application/json,application/vnd.google-earth.kml+xml,application/gpx+xml,text/csv'

export const YAMAPPER_NOTES_NAMESPACE = 'https://yamapper.dev/notes/v1'

export const buildNotesExportFileName = (
  format: NotesTransferFormat,
  date: Date = new Date(),
): string => `yamapper-notes-${formatDateIso(date)}.${NOTES_TRANSFER_EXTENSIONS[format]}`

const closeRing = (coords: readonly LonLat[]): LonLat[] => {
  if (coords.length === 0) return []
  const ring = coords.map(([lon, lat]): LonLat => [lon, lat])
  const first = ring[0]
  const last = ring[ring.length - 1]
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]])
  }
  return ring
}

const geometryToGeoJson = (geometry: NoteGeometry): Geometry | null => {
  switch (geometry.kind) {
    case 'Point':
      return { type: 'Point', coordinates: geometry.coords }
    case 'Line':
      if (geometry.coords.length < 2) return null
      return { type: 'LineString', coordinates: geometry.coords }
    case 'Polygon': {
      const ring = closeRing(geometry.coords)
      if (ring.length < 4) return null
      return { type: 'Polygon', coordinates: [ring] }
    }
    case 'Square': {
      const ring = squareFromCorners(geometry.corners[0], geometry.corners[1])
      if (!ring) return null
      return { type: 'Polygon', coordinates: [closeRing(ring)] }
    }
    case 'Circle': {
      const ring = circleRing(geometry.center, geometry.radiusMeters)
      return { type: 'Polygon', coordinates: [ring] }
    }
    default:
      return null
  }
}

const geometryCoordinates = (geometry: NoteGeometry): LonLat[] => {
  switch (geometry.kind) {
    case 'Point':
      return [geometry.coords]
    case 'Line':
    case 'Polygon':
      return geometry.coords
    case 'Square':
      return squareFromCorners(geometry.corners[0], geometry.corners[1]) ?? []
    case 'Circle':
      return circleRing(geometry.center, geometry.radiusMeters)
    default:
      return []
  }
}

const exportedGroup = (group: NoteGroup): ExportedGroup => ({
  id: group.id,
  name: group.name,
  color: group.color,
  order: group.order,
})

const collectionMetadata = (data: NotesExportData): NotesCollectionMetadata => ({
  version: 1,
  groups: data.groups.map(exportedGroup),
})

const noteMetadata = (item: ExportedNote, data: NotesExportData): NoteTransferMetadata => {
  const group = data.groups.find((candidate) => candidate.id === item.note.groupId)
  const exactGeometry =
    item.note.kind === 'Square' || item.note.kind === 'Circle' ? item.geometry : undefined

  return {
    version: 1,
    id: item.note.id,
    kind: item.note.kind,
    name: item.note.name,
    description: item.note.description,
    date: item.note.date,
    icon: item.note.icon,
    showLabel: item.note.showLabel,
    style: item.note.style,
    groupId: item.note.groupId,
    groupName: group?.name ?? null,
    ...(exactGeometry ? { geometry: exactGeometry } : {}),
  }
}

const featureProperties = (item: ExportedNote, data: NotesExportData): Record<string, unknown> => {
  const group = data.groups.find((candidate) => candidate.id === item.note.groupId)
  const style = resolveNoteStyle(item.note, group)
  const properties: Record<string, unknown> = {
    yamapper: noteMetadata(item, data),
  }
  if (item.note.name) properties.name = item.note.name
  if (item.note.description) properties.description = item.note.description
  properties.stroke = style.color
  properties['stroke-width'] = style.strokeWidth
  properties['stroke-opacity'] = style.opacity
  properties.fill = style.hasFill ? style.color : 'none'
  if (style.hasFill) properties['fill-opacity'] = style.opacity
  return properties
}

/** GeoJSON с полными метаданными в `properties.yamapper` и группами в корне. */
export const serializeNotesGeoJson = (data: NotesExportData): string => {
  const features: Feature[] = []
  for (const item of data.notes) {
    const geometry = geometryToGeoJson(item.geometry)
    if (!geometry) continue
    features.push({
      type: 'Feature',
      geometry,
      properties: featureProperties(item, data),
    })
  }

  const collection: FeatureCollection & { yamapper?: NotesCollectionMetadata } = {
    type: 'FeatureCollection',
    yamapper: collectionMetadata(data),
    features,
  }
  return JSON.stringify(collection, null, 2)
}

const escapeXmlText = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const formatCoordinate = ([longitude, latitude]: LonLat): string => `${longitude},${latitude}`

const formatCoordinateList = (coords: readonly LonLat[]): string =>
  coords.map(formatCoordinate).join(' ')

const buildKmlGeometry = (geometry: NoteGeometry): string | null => {
  const geoJson = geometryToGeoJson(geometry)
  if (!geoJson) return null

  switch (geoJson.type) {
    case 'Point': {
      const [longitude, latitude] = geoJson.coordinates
      return `<Point><coordinates>${longitude},${latitude}</coordinates></Point>`
    }
    case 'LineString':
      return `<LineString><tessellate>1</tessellate><coordinates>${formatCoordinateList(geometryCoordinates(geometry))}</coordinates></LineString>`
    case 'Polygon': {
      const ring = geometryCoordinates(geometry)
      return `<Polygon><outerBoundaryIs><LinearRing><coordinates>${formatCoordinateList(ring)}</coordinates></LinearRing></outerBoundaryIs></Polygon>`
    }
    default:
      return null
  }
}

const extendedData = (name: string, value: unknown): string =>
  `<ExtendedData><Data name="${escapeXmlText(name)}"><value>${escapeXmlText(JSON.stringify(value))}</value></Data></ExtendedData>`

/** KML: группы — в `Document/ExtendedData`, атрибуты заметки — в Placemark. */
export const serializeNotesKml = (data: NotesExportData): string => {
  const placemarks = data.notes
    .map((item) => {
      const geometry = buildKmlGeometry(item.geometry)
      if (!geometry) return null
      const name = item.note.name ? `<name>${escapeXmlText(item.note.name)}</name>` : ''
      const description = item.note.description
        ? `<description>${escapeXmlText(item.note.description)}</description>`
        : ''
      return `<Placemark>${name}${description}${extendedData('yamapper', noteMetadata(item, data))}${geometry}</Placemark>`
    })
    .filter((placemark): placemark is string => placemark !== null)
    .join('\n    ')

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>YaMapper</name>
    ${extendedData('yamapper', collectionMetadata(data))}
    ${placemarks}
  </Document>
</kml>
`
}

const formatGpxPoint = (tag: 'wpt' | 'trkpt', [longitude, latitude]: LonLat): string =>
  `<${tag} lat="${latitude}" lon="${longitude}"/>`

const gpxMetadataElement = (name: 'collection' | 'note', value: unknown): string =>
  `<yamapper:${name}>${escapeXmlText(JSON.stringify(value))}</yamapper:${name}>`

/** GPX 1.1: точки — `wpt`, линии и контуры — `trk`; метаданные в extensions. */
export const serializeNotesGpx = (data: NotesExportData): string => {
  const entries = data.notes
    .map((item) => {
      const coords = geometryCoordinates(item.geometry)
      if (coords.length === 0) return null

      const name = item.note.name ? `<name>${escapeXmlText(item.note.name)}</name>` : ''
      const description = item.note.description
        ? `<desc>${escapeXmlText(item.note.description)}</desc>`
        : ''
      const metadata = `<extensions>${gpxMetadataElement('note', noteMetadata(item, data))}</extensions>`

      if (item.geometry.kind === 'Point') {
        const [longitude, latitude] = coords[0]
        return `<wpt lat="${latitude}" lon="${longitude}">${name}${description}${metadata}</wpt>`
      }

      const points = coords.map((coord) => formatGpxPoint('trkpt', coord)).join('')
      return `<trk>${name}${description}${metadata}<trkseg>${points}</trkseg></trk>`
    })
    .filter((entry): entry is string => entry !== null)
    .join('\n  ')

  const collection = gpxMetadataElement('collection', collectionMetadata(data))
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="YaMapper" xmlns="http://www.topografix.com/GPX/1/1" xmlns:yamapper="${YAMAPPER_NOTES_NAMESPACE}">
  <metadata>
    <name>YaMapper</name>
    <extensions>${collection}</extensions>
  </metadata>
  ${entries}
</gpx>
`
}

const escapeCsvField = (value: string): string => {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

const formatCoordinateCell = ([longitude, latitude]: LonLat): string => `${longitude}, ${latitude}`

/** CSV точек: название, координата, описание, группа. */
export const serializeNotesCsv = (data: NotesExportData): string => {
  const groupNames = new Map(data.groups.map((group) => [group.id, group.name]))
  const rows = ['name,coordinate,description,group']

  for (const item of data.notes) {
    if (item.geometry.kind !== 'Point') continue
    const groupName = item.note.groupId ? (groupNames.get(item.note.groupId) ?? '') : ''
    rows.push(
      [
        escapeCsvField(item.note.name),
        escapeCsvField(formatCoordinateCell(item.geometry.coords)),
        escapeCsvField(item.note.description),
        escapeCsvField(groupName),
      ].join(','),
    )
  }

  return `${rows.join('\r\n')}\r\n`
}

export type ExportNotesOptions = {
  notes: readonly Note[]
  groups: readonly NoteGroup[]
  geometries: Record<string, NoteGeometry>
  format: NotesTransferFormat
  /** Ограничить выборку отмеченными заметками; не задано — все. */
  noteIds?: readonly string[]
}

/**
 * Готовит текст файла выбранного формата.
 *
 * `null` — если выгружать нечего: для CSV это отсутствие точек. Группы при
 * выгрузке части заметок берутся только те, на которые они ссылаются, — иначе
 * файл выбранного объекта тянул бы за собой весь список групп.
 */
export const exportNotesToText = ({
  notes,
  groups,
  geometries,
  format,
  noteIds,
}: ExportNotesOptions): string | null => {
  const selected = noteIds ? new Set(noteIds) : null
  const exportedNotes: ExportedNote[] = []
  for (const note of notes) {
    if (selected && !selected.has(note.id)) continue
    const geometry = geometries[note.id]
    if (!geometry) continue
    if (format === 'csv' && note.kind !== 'Point') continue
    exportedNotes.push({ note, geometry })
  }

  if (exportedNotes.length === 0) return null

  const usedGroupIds = new Set(
    exportedNotes.map((item) => item.note.groupId).filter((id): id is string => id !== null),
  )
  const exportedGroups =
    format === 'csv' || selected
      ? groups.filter((group) => usedGroupIds.has(group.id))
      : [...groups]

  const data: NotesExportData = { notes: exportedNotes, groups: exportedGroups }

  switch (format) {
    case 'kml':
      return serializeNotesKml(data)
    case 'gpx':
      return serializeNotesGpx(data)
    case 'csv':
      return serializeNotesCsv(data)
    default:
      return serializeNotesGeoJson(data)
  }
}
