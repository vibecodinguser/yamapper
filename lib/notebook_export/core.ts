export type NotebookExportFormat = 'geojson' | 'kml' | 'gpx'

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

export const sanitizeFileNamePart = (value: string): string =>
  value
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80)
