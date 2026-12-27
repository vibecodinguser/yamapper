import { gpx, kml } from '@tmcw/togeojson'
import type { Geometry as GeoJsonGeometry } from 'geojson'
import { formatDateDisplay, isValidDisplayDate, parseDateIso } from '@/lib/date_format'
import { parseXmlDocument } from '@/lib/xml/parse_xml'
import { distanceMeters } from '../model/geometry/circle'
import { normalizeGeometry, normalizeNote } from '../model/manifest'
import { HATCH_PATTERNS, NOTE_PALETTE } from '../model/palette'
import { createDefaultStyle, isSupportedColor } from '../model/style_resolution'
import {
  isFilledKind,
  isNoteKind,
  type LonLat,
  type Note,
  type NoteGeometry,
  type NoteHatch,
  type NoteIcon,
  type NoteKind,
} from '../model/types'
import { parseCsvCoordinatePair, parseCsvLatLon, parseCsvRows } from './csv'
import { YAMAPPER_NOTES_NAMESPACE } from './notes_export'
import type {
  ImportCandidate,
  ImportErrorCode,
  ImportedGroup,
  ImportWarning,
  NotesTransferFormat,
  ParsedNotesFile,
  ParseNotesFileResult,
} from './types'

type ParseNotesFileOptions = {
  fileName: string
  text: string
  /** Сегодняшняя дата в формате DD-MM-YYYY: нужна для внешних файлов без даты. */
  today?: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const nonEmptyTrim = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

const readJsonObject = (value: unknown): Record<string, unknown> | null => {
  if (isRecord(value)) return value
  if (typeof value !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(value)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

const readString = (value: unknown): string | null => {
  if (typeof value === 'string') return value
  if (isRecord(value) && typeof value.value === 'string') return value.value
  return null
}

const normalizeDateValue = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (/^\d{2}-\d{2}-\d{4}$/.test(trimmed) && isValidDisplayDate(trimmed)) return trimmed
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = parseDateIso(trimmed)
    return parsed ? formatDateDisplay(parsed) : null
  }
  return null
}

const normalizeImportedGroups = (raw: unknown): ImportedGroup[] => {
  const record = readJsonObject(raw)
  const list = Array.isArray(record?.groups) ? record?.groups : []
  const groups: ImportedGroup[] = []

  for (const [index, value] of list.entries()) {
    if (!isRecord(value)) continue
    const id = nonEmptyTrim(value.id)
    const name = typeof value.name === 'string' ? value.name : ''
    if (!id && name.trim() === '') continue
    const color = isSupportedColor(value.color)
      ? value.color.trim()
      : NOTE_PALETTE[index % NOTE_PALETTE.length]
    const order =
      typeof value.order === 'number' && Number.isFinite(value.order) ? value.order : index
    groups.push({ id, name, color, order })
  }

  return groups
}

const readIcon = (value: unknown): NoteIcon | null => {
  if (!isRecord(value)) return null
  const { kind } = value
  const iconValue = value.value
  if ((kind !== 'builtin' && kind !== 'file') || typeof iconValue !== 'string' || !iconValue) {
    return null
  }
  return { kind, value: iconValue }
}

const readHatch = (value: unknown): NoteHatch | null => {
  if (!isRecord(value)) return null
  const pattern = value.pattern
  if (typeof pattern !== 'string' || !(HATCH_PATTERNS as readonly string[]).includes(pattern)) {
    return null
  }
  return { pattern: pattern as NoteHatch['pattern'] }
}

const readStyle = (
  kind: NoteKind,
  properties: Record<string, unknown>,
  metadata: Record<string, unknown> | null,
) => {
  const base = createDefaultStyle(kind)
  const metaStyle = isRecord(metadata?.style) ? metadata.style : null

  if (metaStyle) {
    return {
      color: isSupportedColor(metaStyle.color) ? metaStyle.color.trim() : null,
      fillColor:
        isFilledKind(kind) && isSupportedColor(metaStyle.fillColor)
          ? metaStyle.fillColor.trim()
          : null,
      hatch: isFilledKind(kind) ? readHatch(metaStyle.hatch) : null,
      opacity: typeof metaStyle.opacity === 'number' ? metaStyle.opacity : base.opacity,
      strokeWidth:
        typeof metaStyle.strokeWidth === 'number' ? metaStyle.strokeWidth : base.strokeWidth,
    }
  }

  const readNumber = (...keys: string[]): number | null => {
    for (const key of keys) {
      const raw = properties[key]
      const parsed = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN
      if (Number.isFinite(parsed)) return parsed
    }
    return null
  }
  const readColor = (...keys: string[]): string | null => {
    for (const key of keys) {
      const raw = properties[key]
      if (isSupportedColor(raw)) return raw.trim()
    }
    return null
  }

  const color = readColor('stroke', 'marker-color', 'fill')
  const fillRaw = properties.fill
  let fillColor = isFilledKind(kind) ? base.fillColor : null
  if (isFilledKind(kind) && typeof fillRaw === 'string') {
    fillColor =
      fillRaw.trim() === 'none' ? null : isSupportedColor(fillRaw) ? fillRaw.trim() : color
  }

  return {
    color,
    fillColor,
    hatch: null,
    opacity: readNumber('stroke-opacity', 'fill-opacity', 'opacity') ?? base.opacity,
    strokeWidth: readNumber('stroke-width') ?? base.strokeWidth,
  }
}

const sanitizePosition = (value: unknown): LonLat | null => {
  if (!Array.isArray(value) || value.length < 2) return null
  const longitude = Number(value[0])
  const latitude = Number(value[1])
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return [longitude, latitude]
}

const sanitizeLine = (value: unknown): LonLat[] => {
  if (!Array.isArray(value)) return []
  const coords: LonLat[] = []
  for (const item of value) {
    const position = sanitizePosition(item)
    if (position) coords.push(position)
  }
  return coords
}

const isClosedRing = (coords: readonly LonLat[]): boolean => {
  if (coords.length < 4) return false
  const first = coords[0]
  const last = coords[coords.length - 1]
  if (first[0] !== last[0] || first[1] !== last[1]) return false
  const unique = new Set(coords.slice(0, -1).map(([lon, lat]) => `${lon}:${lat}`))
  return unique.size >= 3
}

const squareFromRing = (ring: readonly LonLat[]): NoteGeometry | null => {
  if (ring.length < 3) return null
  let minLon = Number.POSITIVE_INFINITY
  let maxLon = Number.NEGATIVE_INFINITY
  let minLat = Number.POSITIVE_INFINITY
  let maxLat = Number.NEGATIVE_INFINITY
  for (const [lon, lat] of ring) {
    minLon = Math.min(minLon, lon)
    maxLon = Math.max(maxLon, lon)
    minLat = Math.min(minLat, lat)
    maxLat = Math.max(maxLat, lat)
  }
  if (minLon === maxLon || minLat === maxLat) return null
  return normalizeGeometry({
    kind: 'Square',
    corners: [
      [minLon, minLat],
      [maxLon, maxLat],
    ],
  })
}

const circleFromRing = (ring: readonly LonLat[]): NoteGeometry | null => {
  const points =
    ring.length > 3 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
      ? ring.slice(0, -1)
      : ring
  if (points.length < 3) return null

  const center: LonLat = [
    points.reduce((sum, [lon]) => sum + lon, 0) / points.length,
    points.reduce((sum, [, lat]) => sum + lat, 0) / points.length,
  ]
  const radiusMeters =
    points.reduce((sum, point) => sum + distanceMeters(center, point), 0) / points.length
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) return null
  return normalizeGeometry({ kind: 'Circle', center, radiusMeters })
}

const geometryFromGeoJson = (
  geometry: GeoJsonGeometry,
  metadata: Record<string, unknown> | null,
  allowExactGeometry: boolean,
): NoteGeometry | null => {
  const metaGeometry = allowExactGeometry ? normalizeGeometry(metadata?.geometry) : null
  if (metaGeometry && (metaGeometry.kind === 'Square' || metaGeometry.kind === 'Circle')) {
    return metaGeometry
  }
  const metaKind = isNoteKind(metadata?.kind) ? metadata.kind : null

  switch (geometry.type) {
    case 'Point':
      return normalizeGeometry({ kind: 'Point', coords: sanitizePosition(geometry.coordinates) })
    case 'LineString': {
      const coords = sanitizeLine(geometry.coordinates)
      if (metaKind === 'Square') return squareFromRing(coords)
      if (metaKind === 'Circle') return circleFromRing(coords)
      if (metaKind === 'Polygon') return normalizeGeometry({ kind: 'Polygon', coords })
      if (metaKind === 'Line') return normalizeGeometry({ kind: 'Line', coords })
      if (isClosedRing(coords)) return normalizeGeometry({ kind: 'Polygon', coords })
      return normalizeGeometry({ kind: 'Line', coords })
    }
    case 'Polygon': {
      const coords = sanitizeLine(geometry.coordinates[0] ?? [])
      if (metaKind === 'Square') return squareFromRing(coords)
      if (metaKind === 'Circle') return circleFromRing(coords)
      return normalizeGeometry({ kind: 'Polygon', coords })
    }
    default:
      return null
  }
}

const expandGeometry = (geometry: GeoJsonGeometry | null): GeoJsonGeometry[] => {
  if (!geometry) return []
  switch (geometry.type) {
    case 'MultiPoint':
      return geometry.coordinates.map((coordinates) => ({ type: 'Point', coordinates }))
    case 'MultiLineString':
      return geometry.coordinates.map((coordinates) => ({ type: 'LineString', coordinates }))
    case 'MultiPolygon':
      return geometry.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }))
    case 'GeometryCollection':
      return geometry.geometries.flatMap(expandGeometry)
    default:
      return [geometry]
  }
}

const buildCandidate = ({
  key,
  sourceId,
  properties,
  metadata,
  geometry,
  today,
}: {
  key: string
  sourceId: string | null
  properties: Record<string, unknown>
  metadata: Record<string, unknown> | null
  geometry: NoteGeometry
  today: string
}): ImportCandidate | null => {
  const kind = geometry.kind
  const metadataName = typeof metadata?.name === 'string' ? metadata.name : null
  const propertyName = readString(properties.name)
  const metadataDescription =
    typeof metadata?.description === 'string' ? metadata.description : null
  const propertyDescription = readString(properties.description)
  const date =
    normalizeDateValue(metadata?.date) ??
    normalizeDateValue(properties.date ?? properties.дата) ??
    today
  const style = readStyle(kind, properties, metadata)
  const groupId = nonEmptyTrim(metadata?.groupId) ?? nonEmptyTrim(properties.groupId) ?? null
  const groupName =
    nonEmptyTrim(metadata?.groupName) ??
    nonEmptyTrim(readString(properties.group) ?? properties.group) ??
    null
  const timestamp = new Date(0).toISOString()

  const rawNote: Note = {
    id: sourceId ?? `import-${key}`,
    kind,
    name: metadataName ?? propertyName ?? '',
    description: metadataDescription ?? propertyDescription ?? '',
    date,
    icon: readIcon(metadata?.icon),
    showLabel: metadata?.showLabel === true,
    style,
    groupId,
    createdAt: timestamp,
    updatedAt: timestamp,
  }
  const note = normalizeNote(rawNote)
  if (!note) return null

  return {
    key,
    sourceId: nonEmptyTrim(sourceId),
    kind: note.kind,
    name: note.name,
    description: note.description,
    date: note.date,
    icon: note.icon,
    showLabel: note.showLabel,
    style: note.style,
    geometry,
    groupId: note.groupId,
    groupName,
  }
}

type ParsedFeaturesContext = {
  format: NotesTransferFormat
  today: string
  metadataKey: string
  groups: ImportedGroup[]
  prefix: string
}

const candidatesFromFeatures = (
  features: readonly unknown[],
  context: ParsedFeaturesContext,
): { items: ImportCandidate[]; warnings: ImportWarning[] } => {
  const items: ImportCandidate[] = []
  const warnings: ImportWarning[] = []
  let order = 0

  const visit = (feature: unknown): void => {
    if (!isRecord(feature) || feature.type !== 'Feature') {
      warnings.push({ code: 'UNSUPPORTED_GEOMETRY' })
      return
    }
    const rawProperties = isRecord(feature.properties) ? feature.properties : {}
    const metadata = readJsonObject(rawProperties[context.metadataKey])
    const geometry = feature.geometry as GeoJsonGeometry | null
    const parts = expandGeometry(geometry)
    if (parts.length === 0) {
      warnings.push({ code: 'UNSUPPORTED_GEOMETRY' })
      return
    }

    for (const [partIndex, part] of parts.entries()) {
      const key = `${context.prefix}-${order}`
      order += 1
      const noteGeometry = geometryFromGeoJson(part, metadata, parts.length === 1)
      if (!noteGeometry) {
        warnings.push({ code: 'UNSUPPORTED_GEOMETRY' })
        continue
      }
      const featureId = nonEmptyTrim(feature.id)
      const metadataId = nonEmptyTrim(metadata?.id)
      const candidate = buildCandidate({
        key,
        // У Multi*-геометрии один исходный id на несколько заметок: вторую и
        // следующие части импортируем как новые объекты, а не как конфликт.
        sourceId: partIndex === 0 ? (metadataId ?? featureId) : null,
        properties: rawProperties,
        metadata,
        geometry: noteGeometry,
        today: context.today,
      })
      if (!candidate) {
        warnings.push({ code: 'UNSUPPORTED_GEOMETRY' })
        continue
      }
      items.push(candidate)
    }
  }

  for (const feature of features) visit(feature)
  return { items, warnings }
}

const localNameOf = (element: Element): string => {
  if (element.localName) return element.localName
  const nodeName = element.nodeName || ''
  const colon = nodeName.indexOf(':')
  return colon === -1 ? nodeName : nodeName.slice(colon + 1)
}

const childElements = (node: Node): Element[] => {
  const elements: Element[] = []
  for (let index = 0; index < node.childNodes.length; index += 1) {
    const child = node.childNodes.item(index)
    if (child && child.nodeType === 1) elements.push(child as Element)
  }
  return elements
}

const findAllElements = (root: Node, predicate: (element: Element) => boolean): Element[] => {
  const found: Element[] = []
  const visit = (node: Node): void => {
    for (const child of childElements(node)) {
      if (predicate(child)) found.push(child)
      visit(child)
    }
  }
  visit(root)
  return found
}

const firstChildByLocalName = (element: Element, localName: string): Element | null =>
  childElements(element).find((child) => localNameOf(child) === localName) ?? null

const readKmlCollectionMetadata = (doc: Document): ImportedGroup[] => {
  const documents = findAllElements(doc, (element) => localNameOf(element) === 'Document')
  const documentElement = documents[0]
  if (!documentElement) return []

  for (const child of childElements(documentElement)) {
    if (localNameOf(child) !== 'ExtendedData') continue
    for (const data of childElements(child)) {
      if (localNameOf(data) !== 'Data' || data.getAttribute('name') !== 'yamapper') continue
      const valueElement = firstChildByLocalName(data, 'value')
      const parsed = readJsonObject(valueElement?.textContent ?? '')
      if (parsed) return normalizeImportedGroups(parsed)
    }
  }
  return []
}

const readGpxCollectionMetadata = (doc: Document): ImportedGroup[] => {
  const collections = findAllElements(
    doc,
    (element) =>
      localNameOf(element) === 'collection' &&
      (element.namespaceURI === YAMAPPER_NOTES_NAMESPACE ||
        (element.nodeName || '').startsWith('yamapper:')),
  )
  for (const collection of collections) {
    const parsed = readJsonObject(collection.textContent ?? '')
    if (parsed) return normalizeImportedGroups(parsed)
  }
  return []
}

const parseGeoJson = (text: string, today: string): ParseNotesFileResult => {
  let root: unknown
  try {
    root = JSON.parse(text)
  } catch {
    return { ok: false, error: 'INVALID_GEOJSON' }
  }
  if (!isRecord(root)) return { ok: false, error: 'INVALID_GEOJSON' }

  let features: unknown[]
  let groups: ImportedGroup[] = []
  if (root.type === 'FeatureCollection') {
    if (!Array.isArray(root.features)) return { ok: false, error: 'INVALID_GEOJSON' }
    features = root.features
    groups = normalizeImportedGroups(root.yamapper)
  } else if (root.type === 'Feature') {
    features = [root]
  } else if (typeof root.type === 'string') {
    features = [{ type: 'Feature', geometry: root, properties: null }]
  } else {
    return { ok: false, error: 'INVALID_GEOJSON' }
  }

  const { items, warnings } = candidatesFromFeatures(features, {
    format: 'geojson',
    today,
    metadataKey: 'yamapper',
    groups,
    prefix: 'geojson',
  })
  if (items.length === 0) return { ok: false, error: 'EMPTY' }
  return {
    ok: true,
    value: { format: 'geojson', groups, items, warnings } satisfies ParsedNotesFile,
  }
}

const parseKml = (text: string, today: string): ParseNotesFileResult => {
  let doc: Document
  try {
    doc = parseXmlDocument(text)
  } catch {
    return { ok: false, error: 'INVALID_XML' }
  }
  const groups = readKmlCollectionMetadata(doc)
  let collection: { features?: unknown[] }
  try {
    collection = kml(doc) as { features?: unknown[] }
  } catch {
    return { ok: false, error: 'INVALID_XML' }
  }
  const { items, warnings } = candidatesFromFeatures(collection.features ?? [], {
    format: 'kml',
    today,
    metadataKey: 'yamapper',
    groups,
    prefix: 'kml',
  })
  if (items.length === 0) return { ok: false, error: 'EMPTY' }
  return { ok: true, value: { format: 'kml', groups, items, warnings } }
}

const parseGpx = (text: string, today: string): ParseNotesFileResult => {
  let doc: Document
  try {
    doc = parseXmlDocument(text)
  } catch {
    return { ok: false, error: 'INVALID_XML' }
  }
  const groups = readGpxCollectionMetadata(doc)
  let collection: { features?: unknown[] }
  try {
    collection = gpx(doc) as { features?: unknown[] }
  } catch {
    return { ok: false, error: 'INVALID_XML' }
  }
  const { items, warnings } = candidatesFromFeatures(collection.features ?? [], {
    format: 'gpx',
    today,
    metadataKey: 'yamapper_note',
    groups,
    prefix: 'gpx',
  })
  if (items.length === 0) return { ok: false, error: 'EMPTY' }
  return { ok: true, value: { format: 'gpx', groups, items, warnings } }
}

const normalizeHeader = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, '_')

const columnIndex = (header: readonly string[], aliases: readonly string[]): number =>
  header.findIndex((column) => aliases.includes(column))

const parseCsv = (text: string, today: string): ParseNotesFileResult => {
  const rows = parseCsvRows(text)
  if (rows.length === 0) return { ok: false, error: 'EMPTY' }

  const header = rows[0].map(normalizeHeader)
  const nameIdx = columnIndex(header, ['name', 'название', 'наименование', 'title'])
  const descriptionIdx = columnIndex(header, ['description', 'описание', 'desc'])
  const groupIdx = columnIndex(header, ['group', 'группа'])
  const dateIdx = columnIndex(header, ['date', 'дата'])
  const idIdx = columnIndex(header, ['id'])
  const latIdx = columnIndex(header, ['lat', 'latitude', 'широта'])
  const lonIdx = columnIndex(header, ['lon', 'lng', 'longitude', 'долгота'])
  const coordinateIdx = columnIndex(header, [
    'coordinate',
    'coordinates',
    'coords',
    'координата',
    'координаты',
  ])

  const hasLatLon = latIdx >= 0 && lonIdx >= 0
  if (!hasLatLon && coordinateIdx < 0) return { ok: false, error: 'CSV_HEADER' }
  if (rows.length === 1) return { ok: false, error: 'EMPTY' }

  const items: ImportCandidate[] = []
  const warnings: ImportWarning[] = []
  const style = createDefaultStyle('Point')

  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index]
    const rowNumber = index + 1
    const cell = (column: number): string => (column >= 0 ? (row[column] ?? '').trim() : '')

    const coords = hasLatLon
      ? parseCsvLatLon(cell(latIdx), cell(lonIdx))
      : parseCsvCoordinatePair(cell(coordinateIdx))
    if (!coords) {
      warnings.push({ code: 'INVALID_ROW', row: rowNumber })
      continue
    }

    const groupName = cell(groupIdx) || null
    items.push({
      key: `csv-${rowNumber}`,
      sourceId: cell(idIdx) || null,
      kind: 'Point',
      name: cell(nameIdx),
      description: cell(descriptionIdx),
      date: normalizeDateValue(cell(dateIdx)) ?? today,
      icon: null,
      showLabel: false,
      style,
      geometry: { kind: 'Point', coords },
      groupId: null,
      groupName,
    })
  }

  if (items.length === 0) return { ok: false, error: 'EMPTY' }
  return { ok: true, value: { format: 'csv', groups: [], items, warnings } }
}

const detectFormat = (fileName: string, text: string): NotesTransferFormat | null => {
  const extension = fileName.toLowerCase().split('.').pop() ?? ''
  if (extension === 'geojson' || extension === 'json') return 'geojson'
  if (extension === 'kml') return 'kml'
  if (extension === 'gpx') return 'gpx'
  if (extension === 'csv' || extension === 'tsv') return 'csv'

  const trimmed = text.trimStart()
  if (trimmed.startsWith('{')) return 'geojson'
  if (/<kml[\s>]/i.test(trimmed)) return 'kml'
  if (/<gpx[\s>]/i.test(trimmed)) return 'gpx'
  return null
}

/** Разбирает файл импорта в кандидатов заметок. */
export const parseNotesTransferFile = ({
  fileName,
  text,
  today = formatDateDisplay(new Date()),
}: ParseNotesFileOptions): ParseNotesFileResult => {
  if (text.trim() === '') return { ok: false, error: 'EMPTY' }
  const format = detectFormat(fileName, text)
  if (!format) return { ok: false, error: 'UNSUPPORTED_FORMAT' }

  switch (format) {
    case 'geojson':
      return parseGeoJson(text, today)
    case 'kml':
      return parseKml(text, today)
    case 'gpx':
      return parseGpx(text, today)
    default:
      return parseCsv(text, today)
  }
}

export type { ImportErrorCode }
