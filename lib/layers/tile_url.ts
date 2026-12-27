/**
 * Проверка и сборка URL тайловых подложек (XYZ и WMS).
 *
 * Чистые функции без DOM: их используют форма добавления, MAIN-мир при
 * отрисовке тайлов и тесты.
 */

import type { Layer, TileLayer, WmsCrs, WmsVersion } from './model'

export type TileUrlErrorCode =
  | 'EMPTY_URL'
  | 'INVALID_URL'
  | 'NOT_HTTPS'
  | 'CREDENTIALS'
  | 'MISSING_XYZ'
  | 'MISSING_LAYERS'
  | 'EMPTY_FORMAT'
  | 'INVALID_VERSION'
  | 'UNSUPPORTED_CRS'
  | 'INVALID_ZOOM'

export type TileUrlValidation = { ok: true } | { ok: false; code: TileUrlErrorCode }

export type WmsConfig = {
  url: string
  layers: string
  version: WmsVersion
  format: string
  crs: WmsCrs
}

export type WmsBbox = [number, number, number, number]

const XYZ_PLACEHOLDERS = ['{z}', '{x}', '{y}'] as const
const MAX_MERCATOR_LAT = 85.0511287798066
const MERCATOR_HALF_WORLD = 20037508.342789244

const parseHttpsUrl = (
  raw: string,
): { ok: true; url: URL } | { ok: false; code: TileUrlErrorCode } => {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: false, code: 'EMPTY_URL' }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return { ok: false, code: 'INVALID_URL' }
  }
  if (url.protocol !== 'https:') return { ok: false, code: 'NOT_HTTPS' }
  if (url.username || url.password) return { ok: false, code: 'CREDENTIALS' }
  if (!url.hostname) return { ok: false, code: 'INVALID_URL' }
  return { ok: true, url }
}

export const validateXyzTemplate = (template: string): TileUrlValidation => {
  const trimmed = template.trim()
  const parsed = parseHttpsUrl(trimmed)
  if (!parsed.ok) return parsed
  for (const placeholder of XYZ_PLACEHOLDERS) {
    if (!trimmed.includes(placeholder)) return { ok: false, code: 'MISSING_XYZ' }
  }
  return { ok: true }
}

export const buildXyzTileUrl = (
  template: string,
  { x, y, z }: { x: number; y: number; z: number },
): string | null => {
  if (!validateXyzTemplate(template).ok) return null
  if (!Number.isInteger(z) || z < 0 || z > 24) return null
  const maxIndex = 2 ** z - 1
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return null
  if (x > maxIndex || y > maxIndex) return null
  return template
    .trim()
    .replaceAll('{z}', String(z))
    .replaceAll('{x}', String(x))
    .replaceAll('{y}', String(y))
    .replaceAll('{s}', 'a')
}

export const normalizeWmsVersion = (value: unknown): WmsVersion | null => {
  if (value === '1.1.1' || value === '1.3.0') return value
  return null
}

export const validateWmsConfig = (config: {
  url: string
  layers: string
  version?: unknown
  crs?: unknown
  format?: string
}): TileUrlValidation => {
  const parsed = parseHttpsUrl(config.url)
  if (!parsed.ok) return parsed
  if (!config.layers.trim()) return { ok: false, code: 'MISSING_LAYERS' }
  if (!normalizeWmsVersion(config.version)) return { ok: false, code: 'INVALID_VERSION' }
  if (config.crs !== undefined && config.crs !== 'EPSG:3857') {
    return { ok: false, code: 'UNSUPPORTED_CRS' }
  }
  if (config.format !== undefined && !config.format.trim()) {
    return { ok: false, code: 'EMPTY_FORMAT' }
  }
  return { ok: true }
}

export const validateZoomRange = (
  minZoom: number | undefined,
  maxZoom: number | undefined,
): TileUrlValidation => {
  if (minZoom !== undefined && (!Number.isInteger(minZoom) || minZoom < 0 || minZoom > 24)) {
    return { ok: false, code: 'INVALID_ZOOM' }
  }
  if (maxZoom !== undefined && (!Number.isInteger(maxZoom) || maxZoom < 0 || maxZoom > 24)) {
    return { ok: false, code: 'INVALID_ZOOM' }
  }
  if (minZoom !== undefined && maxZoom !== undefined && minZoom > maxZoom) {
    return { ok: false, code: 'INVALID_ZOOM' }
  }
  return { ok: true }
}

const formatBboxNumber = (value: number): string => {
  const rounded = Math.round(value * 1e6) / 1e6
  return String(rounded)
}

export const buildWmsTileUrl = (
  config: WmsConfig,
  bbox: WmsBbox,
  { width = 256, height = 256 }: { width?: number; height?: number } = {},
): string | null => {
  if (!validateWmsConfig(config).ok) return null
  let url: URL
  try {
    url = new URL(config.url.trim())
  } catch {
    return null
  }
  const params = url.searchParams
  params.set('SERVICE', 'WMS')
  params.set('REQUEST', 'GetMap')
  params.set('VERSION', config.version)
  params.set('LAYERS', config.layers.trim())
  params.set('STYLES', '')
  params.set('FORMAT', config.format.trim() || 'image/png')
  params.set('TRANSPARENT', 'true')
  params.set('WIDTH', String(width))
  params.set('HEIGHT', String(height))
  params.set(config.version === '1.1.1' ? 'SRS' : 'CRS', config.crs)
  params.set('BBOX', bbox.map(formatBboxNumber).join(','))
  return url.toString()
}

/** Доля мира Web Mercator в пикселях на заданном уровне зума. */
export const worldSizeAtZoom = (zoom: number, tileSize = 256): number => tileSize * 2 ** zoom

export const lonLatToWorldPixel = (
  [lon, lat]: [number, number],
  zoom: number,
  tileSize = 256,
): [number, number] => {
  const worldSize = worldSizeAtZoom(zoom, tileSize)
  const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat))
  const latRad = (clampedLat * Math.PI) / 180
  const x = ((lon + 180) / 360) * worldSize
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * worldSize
  return [x, y]
}

export const worldPixelToLonLat = (
  [px, py]: [number, number],
  zoom: number,
  tileSize = 256,
): [number, number] => {
  const worldSize = worldSizeAtZoom(zoom, tileSize)
  const lon = (px / worldSize) * 360 - 180
  const n = Math.PI - (2 * Math.PI * py) / worldSize
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n))
  return [lon, lat]
}

/** Границы тайла в метрах Web Mercator — для BBOX WMS. */
export const tileMercatorBbox = (x: number, y: number, z: number): WmsBbox => {
  const tilesPerSide = 2 ** z
  const tileSpan = (MERCATOR_HALF_WORLD * 2) / tilesPerSide
  const minX = -MERCATOR_HALF_WORLD + x * tileSpan
  const maxX = minX + tileSpan
  const maxY = MERCATOR_HALF_WORLD - y * tileSpan
  const minY = maxY - tileSpan
  return [minX, minY, maxX, maxY]
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const XYZ_PLACEHOLDER_PATTERNS: Record<string, string> = {
  '{z}': '\\d+',
  '{x}': '\\d+',
  '{y}': '\\d+',
  '{s}': '[a-z0-9]',
}

const buildXyzTemplateRegExp = (template: string): RegExp | null => {
  const trimmed = template.trim()
  if (!validateXyzTemplate(trimmed).ok) return null
  const pattern = trimmed
    .split(/(\{[sxyz]\})/)
    .map((part) => XYZ_PLACEHOLDER_PATTERNS[part] ?? escapeRegExp(part))
    .join('')
  try {
    return new RegExp(`^${pattern}$`)
  } catch {
    return null
  }
}

const isWmsTileUrlAllowed = (url: URL, layer: TileLayer): boolean => {
  if (layer.kind !== 'wms') return false
  const config = {
    url: layer.url,
    layers: layer.wmsLayers ?? '',
    version: layer.wmsVersion ?? '1.1.1',
    format: layer.wmsFormat ?? 'image/png',
    crs: layer.wmsCrs ?? 'EPSG:3857',
  }
  if (!validateWmsConfig(config).ok) return false
  let base: URL
  try {
    base = new URL(layer.url.trim())
  } catch {
    return false
  }
  if (url.origin !== base.origin || url.pathname !== base.pathname) return false
  if (url.searchParams.get('SERVICE')?.toUpperCase() !== 'WMS') return false
  if (url.searchParams.get('REQUEST')?.toLowerCase() !== 'getmap') return false
  return url.searchParams.get('LAYERS') === config.layers.trim()
}

/**
 * Разрешён ли запрос тайла текущими слоями.
 *
 * Фоновый скрипт скачивает картинки по просьбе MAIN-мира, поэтому нельзя
 * давать странице качать произвольные адреса через расширение: URL обязан
 * совпадать с шаблоном XYZ или базой WMS одного из добавленных слоёв.
 */
export const isTileUrlAllowedByLayers = (url: string, layers: readonly Layer[]): boolean => {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false
  for (const layer of layers) {
    if (layer.kind === 'xyz') {
      const pattern = buildXyzTemplateRegExp(layer.url)
      if (pattern?.test(url)) return true
      continue
    }
    if (layer.kind === 'wms' && isWmsTileUrlAllowed(parsed, layer)) return true
  }
  return false
}
