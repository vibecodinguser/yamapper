/**
 * Поиск кадастрового объекта в НСПД и преобразование его контура в геометрию
 * временного слоя.
 *
 * Модуль не знает про React и браузерные разрешения: запрос выполняет
 * background (у него есть доступ к `nspd.gov.ru`), а сюда передаётся `fetch`.
 * Ответ поиска приходит в Web Mercator (EPSG:3857) и переводится в WGS84.
 */

import type { Feature, FeatureCollection, Geometry, Position } from 'geojson'
import { isClosedPath } from '@/lib/geometry_validation'
import { normalizeFeatureCollectionToWgs84 } from '@/lib/nspd/coordinates'
import { extractCadastralNumber } from '@/lib/nspd/extractor'
import type { LayerGeometry, LayerPath, LayerPoint } from './model'
import type { NspdCadastralSearchResult } from './protocol'

const NSPD_ORIGIN = 'https://nspd.gov.ru'
export const NSPD_SEARCH_ENDPOINT = `${NSPD_ORIGIN}/api/geoportal/v2/search/geoportal`
export const NSPD_GEOMETRY_ENDPOINT = `${NSPD_ORIGIN}/api/geoportal/v1/categories`

/**
 * Заголовки и referrer для запросов к НСПД.
 *
 * WAF НСПД отклоняет запросы без Referer (403), поэтому в фоне явно
 * подставляем адрес карты НСПД и разрешаем передать его между источниками.
 */
const NSPD_REQUEST_INIT: RequestInit = {
  headers: { Accept: 'application/json' },
  credentials: 'omit',
  referrer: `${NSPD_ORIGIN}/map?thematic=PKK`,
  referrerPolicy: 'unsafe-url',
}

const CADASTRAL_NUMBER_PATTERN = /^\d{1,2}:\d{1,2}:\d{6,7}:\d+$/

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type NspdSearchErrorCode = 'INVALID_NUMBER' | 'NOT_FOUND' | 'FAILED'

export type NspdSearchOutcome =
  | { ok: true; result: NspdCadastralSearchResult }
  | { ok: false; error: NspdSearchErrorCode }

/**
 * Приводит введённый номер к виду `77:01:0001076:2948`.
 *
 * Пользователь может вставить номер с пробелами или дефисами вместо
 * двоеточий — НСПД такие варианты тоже понимает.
 */
export const normalizeCadastralNumber = (raw: string): string | null => {
  if (typeof raw !== 'string') return null
  const compact = raw
    .trim()
    .replace(/\s*[-:]\s*/g, ':')
    .replace(/\s+/g, ':')
  if (!CADASTRAL_NUMBER_PATTERN.test(compact)) return null
  return compact
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isPosition = (value: unknown): value is Position =>
  Array.isArray(value) &&
  value.length >= 2 &&
  typeof value[0] === 'number' &&
  typeof value[1] === 'number' &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1])

const toLonLat = (value: unknown): [number, number] | null => {
  if (!isPosition(value)) return null
  return [value[0], value[1]]
}

const isFeatureWithGeometry = (value: unknown): value is Feature => {
  if (!isRecord(value) || value.type !== 'Feature') return false
  if (!isRecord(value.geometry) || typeof value.geometry.type !== 'string') return false
  return true
}

/** Достаёт массив Feature из ответа поиска или геометрии НСПД. */
export const parseNspdFeatures = (payload: unknown): Feature[] => {
  if (!isRecord(payload)) return []
  if (payload.type === 'FeatureCollection' && Array.isArray(payload.features)) {
    return payload.features.filter(isFeatureWithGeometry)
  }
  if (Array.isArray(payload.features)) {
    return payload.features.filter(isFeatureWithGeometry)
  }
  if (isRecord(payload.data)) {
    return parseNspdFeatures(payload.data)
  }
  return []
}

const getFeatureOptions = (feature: Feature): Record<string, unknown> | null => {
  const properties = feature.properties
  if (!isRecord(properties)) return null
  return isRecord(properties.options) ? properties.options : null
}

/** Кадастровый номер объекта из свойств ответа НСПД. */
export const getFeatureCadastralNumber = (feature: Feature): string | null => {
  const properties = isRecord(feature.properties) ? feature.properties : {}
  const options = getFeatureOptions(feature) ?? {}
  const candidates = [
    options.cad_number,
    options.cad_num,
    properties.cad_number,
    properties.cad_num,
    properties.externalKey,
    properties.descr,
    properties.label,
    properties.name,
  ]

  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue
    const normalized = normalizeCadastralNumber(candidate)
    if (normalized) return normalized
    const extracted = extractCadastralNumber(candidate)
    if (extracted) return extracted
  }
  return null
}

const hasAreaGeometry = (feature: Feature): boolean => {
  const type = feature.geometry.type
  return type !== 'Point' && type !== 'MultiPoint'
}

/**
 * Выбирает объект, совпадающий с запрошенным номером.
 *
 * Поиск НСПД по строке возвращает и похожие объекты, поэтому точное
 * совпадение важнее порядка выдачи; при равенстве предпочитаем контур, а не
 * точку. Если API вернул единственный объект без распознанного номера,
 * считаем его найденным.
 */
export const selectBestSearchFeature = (
  features: readonly Feature[],
  cadNumber: string,
): Feature | null => {
  const exact = features.filter((feature) => getFeatureCadastralNumber(feature) === cadNumber)
  if (exact.length > 0) {
    return exact.find(hasAreaGeometry) ?? exact[0] ?? null
  }
  const onlyFeature = features.length === 1 ? features[0] : undefined
  if (onlyFeature && getFeatureCadastralNumber(onlyFeature) === null) return onlyFeature
  return null
}

const normalizeRing = (ring: unknown): number[][] | null => {
  if (!Array.isArray(ring)) return null
  const coords: number[][] = []
  for (const point of ring) {
    const coords2d = toLonLat(point)
    if (coords2d) coords.push(coords2d)
  }
  if (coords.length < 3) return null

  const first = coords[0]
  const last = coords[coords.length - 1]
  if (!first || !last) return null
  if (first[0] !== last[0] || first[1] !== last[1]) {
    coords.push([first[0], first[1]])
  }
  if (!isClosedPath(coords)) return null
  return coords
}

const collectGeometry = (
  geometry: Geometry | null | undefined,
  points: LayerPoint[],
  paths: LayerPath[],
  name?: string,
): void => {
  if (!geometry) return

  const addPoint = (value: unknown): void => {
    const coords = toLonLat(value)
    if (!coords) return
    points.push({ id: `point-${points.length}`, coords, name })
  }

  const addLine = (value: unknown): void => {
    if (!Array.isArray(value)) return
    const coords: number[][] = []
    for (const point of value) {
      const coords2d = toLonLat(point)
      if (coords2d) coords.push(coords2d)
    }
    if (coords.length < 2) return
    paths.push({ id: `path-${paths.length}`, coords, closed: false, name })
  }

  const addPolygonOuterRing = (value: unknown): void => {
    if (!Array.isArray(value)) return
    // GeoJSON: первое кольцо — внешний контур, остальные — дыры.
    // Модель временного слоя дыры не поддерживает, поэтому берём только его.
    const coords = normalizeRing(value[0])
    if (!coords) return
    paths.push({ id: `path-${paths.length}`, coords, closed: true, name })
  }

  switch (geometry.type) {
    case 'Point':
      addPoint(geometry.coordinates)
      break
    case 'MultiPoint':
      for (const point of geometry.coordinates) addPoint(point)
      break
    case 'LineString':
      addLine(geometry.coordinates)
      break
    case 'MultiLineString':
      for (const line of geometry.coordinates) addLine(line)
      break
    case 'Polygon':
      addPolygonOuterRing(geometry.coordinates)
      break
    case 'MultiPolygon':
      for (const polygon of geometry.coordinates) addPolygonOuterRing(polygon)
      break
    case 'GeometryCollection':
      for (const item of geometry.geometries) collectGeometry(item, points, paths, name)
      break
    default:
      break
  }
}

/** Преобразует GeoJSON-геометрию (в WGS84) в геометрию временного слоя. */
export const featureToLayerGeometry = (feature: Feature): LayerGeometry | null => {
  const points: LayerPoint[] = []
  const paths: LayerPath[] = []
  const properties = isRecord(feature.properties) ? feature.properties : {}
  const name =
    typeof properties.name === 'string' && properties.name.trim()
      ? properties.name.trim()
      : undefined
  collectGeometry(feature.geometry, points, paths, name)
  if (points.length === 0 && paths.length === 0) return null
  return { points, paths }
}

/** Границы и центр геометрии в WGS84: `[minLon, minLat, maxLon, maxLat]`. */
export const calculateGeometryBounds = (
  geometry: LayerGeometry,
): { bbox: [number, number, number, number]; center: [number, number] } | null => {
  let minLon = Number.POSITIVE_INFINITY
  let minLat = Number.POSITIVE_INFINITY
  let maxLon = Number.NEGATIVE_INFINITY
  let maxLat = Number.NEGATIVE_INFINITY
  let hasCoords = false

  const extend = (coords: readonly number[]): void => {
    const lon = coords[0]
    const lat = coords[1]
    if (
      typeof lon !== 'number' ||
      typeof lat !== 'number' ||
      !Number.isFinite(lon) ||
      !Number.isFinite(lat)
    ) {
      return
    }
    hasCoords = true
    minLon = Math.min(minLon, lon)
    minLat = Math.min(minLat, lat)
    maxLon = Math.max(maxLon, lon)
    maxLat = Math.max(maxLat, lat)
  }

  for (const point of geometry.points) extend(point.coords)
  for (const path of geometry.paths) {
    for (const coords of path.coords) extend(coords)
  }

  if (!hasCoords) return null
  return {
    bbox: [minLon, minLat, maxLon, maxLat],
    center: [(minLon + maxLon) / 2, (minLat + maxLat) / 2],
  }
}

const fetchJson = async (url: string, fetchImpl: FetchLike): Promise<unknown> => {
  const response = await fetchImpl(url, NSPD_REQUEST_INIT)
  if (response.status === 204) return null
  if (!response.ok) {
    throw new Error(`NSPD HTTP ${response.status}`)
  }
  return response.json()
}

const getGeometryIds = (feature: Feature): { id: string; category: string } | null => {
  if (feature.id === undefined || feature.id === null || feature.id === '') return null
  const properties = isRecord(feature.properties) ? feature.properties : {}
  const category = properties.category
  if (typeof category !== 'number' && typeof category !== 'string') return null
  if (String(category).trim() === '') return null
  return { id: String(feature.id), category: String(category) }
}

/** Пытается дозапросить контур для точечного результата (здание, помещение). */
const fetchContourFeature = async (
  feature: Feature,
  fetchImpl: FetchLike,
): Promise<Feature | null> => {
  const ids = getGeometryIds(feature)
  if (!ids) return null
  const url = `${NSPD_GEOMETRY_ENDPOINT}/${encodeURIComponent(ids.category)}/geom/geojson?ids=${encodeURIComponent(ids.id)}`
  try {
    const payload = await fetchJson(url, fetchImpl)
    const contour = parseNspdFeatures(payload).find(
      (candidate) => candidate.geometry && hasAreaGeometry(candidate),
    )
    if (!contour) return null
    return { ...feature, geometry: contour.geometry }
  } catch (error: unknown) {
    console.warn('[yamapper] NSPD geometry lookup failed:', error)
    return null
  }
}

const getFeatureAddress = (feature: Feature): string | undefined => {
  const properties = isRecord(feature.properties) ? feature.properties : {}
  const options = getFeatureOptions(feature) ?? {}
  if (typeof options.readable_address === 'string' && options.readable_address.trim()) {
    return options.readable_address.trim()
  }
  if (typeof properties.readable_address === 'string' && properties.readable_address.trim()) {
    return properties.readable_address.trim()
  }
  return undefined
}

/**
 * Ищет объект по кадастровому номеру и возвращает его контур в WGS84.
 *
 * Ошибки сети и HTTP не бросаются наружу: попап получает код, чтобы показать
 * понятное сообщение.
 */
export const searchNspdCadastralObject = async (
  rawQuery: string,
  fetchImpl: FetchLike = fetch,
): Promise<NspdSearchOutcome> => {
  const cadNumber = normalizeCadastralNumber(rawQuery)
  if (!cadNumber) return { ok: false, error: 'INVALID_NUMBER' }

  try {
    const params = new URLSearchParams({ query: cadNumber, thematicSearchId: '1' })
    const payload = await fetchJson(`${NSPD_SEARCH_ENDPOINT}?${params.toString()}`, fetchImpl)
    const features = parseNspdFeatures(payload)
    let feature = selectBestSearchFeature(features, cadNumber)
    if (!feature) return { ok: false, error: 'NOT_FOUND' }

    if (!hasAreaGeometry(feature)) {
      const contour = await fetchContourFeature(feature, fetchImpl)
      if (contour) feature = contour
    }

    const normalizedCollection: FeatureCollection = normalizeFeatureCollectionToWgs84({
      type: 'FeatureCollection',
      features: [feature],
    })
    const normalizedFeature = normalizedCollection.features[0]
    if (!normalizedFeature) return { ok: false, error: 'NOT_FOUND' }

    const geometry = featureToLayerGeometry(normalizedFeature)
    if (!geometry) return { ok: false, error: 'NOT_FOUND' }

    const bounds = calculateGeometryBounds(geometry)
    if (!bounds) return { ok: false, error: 'NOT_FOUND' }

    const properties = isRecord(normalizedFeature.properties) ? normalizedFeature.properties : {}
    const categoryName =
      typeof properties.categoryName === 'string' && properties.categoryName.trim()
        ? properties.categoryName.trim()
        : undefined
    const address = getFeatureAddress(normalizedFeature)

    const result: NspdCadastralSearchResult = {
      cadNumber,
      geometry,
      featureCount: 1,
      bbox: bounds.bbox,
      center: bounds.center,
    }
    if (address) result.address = address
    if (categoryName) result.categoryName = categoryName
    return { ok: true, result }
  } catch (error: unknown) {
    console.warn('[yamapper] NSPD search failed:', error)
    return { ok: false, error: 'FAILED' }
  }
}
