import type { Note, NoteGeometry, NoteGroup, NoteIcon, NoteKind, NoteStyle } from '../model/types'

/**
 * Форматы переноса заметок.
 *
 * GeoJSON, KML и GPX хранят геометрию и стандартные имена, а полные атрибуты
 * заметки (вид, стиль, группа, иконка) едут в `yamapper`-метаданных этих же
 * файлов. CSV — таблица точек для массовой загрузки из таблицы.
 */
export type NotesTransferFormat = 'geojson' | 'kml' | 'gpx' | 'csv'

export type ExportedNote = {
  note: Note
  geometry: NoteGeometry
}

export type ExportedGroup = Pick<NoteGroup, 'id' | 'name' | 'color' | 'order'>

export type NotesExportData = {
  notes: ExportedNote[]
  groups: NoteGroup[]
}

/**
 * Метаданные заметки внутри файла.
 *
 * `geometry` кладётся только для квадрата и круга: в GeoJSON/KML/GPX они
 * становятся обычным контуром, и без точных углов/радиуса обратно их уже не
 * собрать. Для точки, линии и полигона геометрия читается из самого файла —
 * если её поправили в другом редакторе, импорт возьмёт правку.
 */
export type NoteTransferMetadata = {
  version: 1
  id: string
  kind: NoteKind
  name: string
  description: string
  date: string
  icon: NoteIcon | null
  showLabel: boolean
  style: NoteStyle
  groupId: string | null
  groupName: string | null
  geometry?: NoteGeometry
}

export type NotesCollectionMetadata = {
  version: 1
  groups: ExportedGroup[]
}

export type ImportedGroup = {
  id: string | null
  name: string
  color: string
  order: number
}

export type ImportCandidate = {
  /** Стабильный ключ строки предпросмотра. */
  key: string
  sourceId: string | null
  kind: NoteKind
  name: string
  description: string
  date: string
  icon: NoteIcon | null
  showLabel: boolean
  style: NoteStyle
  geometry: NoteGeometry
  groupId: string | null
  groupName: string | null
}

export type ImportWarningCode = 'UNSUPPORTED_GEOMETRY' | 'INVALID_ROW'

export type ImportWarning = {
  code: ImportWarningCode
  row?: number
}

export type ParsedNotesFile = {
  format: NotesTransferFormat
  groups: ImportedGroup[]
  items: ImportCandidate[]
  warnings: ImportWarning[]
}

export type ImportErrorCode =
  | 'UNSUPPORTED_FORMAT'
  | 'INVALID_GEOJSON'
  | 'INVALID_XML'
  | 'CSV_HEADER'
  | 'EMPTY'

export type ParseNotesFileResult =
  | { ok: true; value: ParsedNotesFile }
  | { ok: false; error: ImportErrorCode }

export type NotesTransferMimeTypes = Record<NotesTransferFormat, string>
