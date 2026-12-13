import type { GoToSource } from '@/lib/go_to_sources'

export type MapLocation = {
  longitude: number
  latitude: number
  zoom: number
  layer?: string
}

const MERCATOR_RADIUS = 6_378_137

const padTwoDigits = (value: number): string => String(value).padStart(2, '0')

const clampLatitude = (latitude: number): number => Math.max(-89.5, Math.min(89.5, latitude))

const applyZoomTransform = (
  zoom: number,
  countZoom: readonly [number, number] | undefined,
  maxZoom: number | undefined,
): number => {
  let nextZoom = zoom
  if (maxZoom !== undefined) nextZoom = Math.min(nextZoom, maxZoom)
  if (countZoom) nextZoom = countZoom[0] * nextZoom + countZoom[1]
  return nextZoom
}

const convertToMercator = (longitude: number, latitude: number): { lon: number; lat: number } => {
  const lon = MERCATOR_RADIUS * longitude * (Math.PI / 180)
  const lat = MERCATOR_RADIUS * Math.log(Math.tan(Math.PI / 4 + (latitude * (Math.PI / 180)) / 2))
  return { lon, lat }
}

const readNmapsSearchParams = (href: string): URLSearchParams | null => {
  try {
    const normalized = new URL(href.replace('/#!', ''))
    if (normalized.searchParams.has('ll') || normalized.searchParams.has('z')) {
      return normalized.searchParams
    }
  } catch {
    // fallback: разбор query из hash
  }

  const hashIndex = href.indexOf('#')
  if (hashIndex === -1) return null

  const queryIndex = href.indexOf('?', hashIndex)
  if (queryIndex === -1) return null

  return new URLSearchParams(href.slice(queryIndex + 1))
}

const parseMapLocationFromSearchParams = (params: URLSearchParams): MapLocation | null => {
  const ll = params.get('ll')
  const zoomParam = params.get('z')
  if (!ll || !zoomParam) return null

  const [lonRaw, latRaw] = ll.split(',')
  const longitude = Number(lonRaw)
  const latitude = Number(latRaw)
  const zoom = Number(zoomParam)
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || !Number.isFinite(zoom)) {
    return null
  }

  const layer = params.get('l') || undefined

  return {
    longitude,
    latitude: clampLatitude(latitude),
    zoom,
    layer,
  }
}

/** Извлекает координаты и зум из URL редактора НЯК. */
export const getMapLocationFromUrl = (href: string): MapLocation | null => {
  try {
    const params = readNmapsSearchParams(href)
    if (!params) return null
    return parseMapLocationFromSearchParams(params)
  } catch {
    return null
  }
}

export const resolveMapLocationForSource = (
  location: MapLocation,
  source: GoToSource,
): MapLocation => {
  const zoom = applyZoomTransform(location.zoom, source.countZoom, source.maxZoom)
  if (!source.convert) {
    return { ...location, zoom }
  }

  const converted = convertToMercator(location.longitude, location.latitude)
  return {
    longitude: converted.lon,
    latitude: converted.lat,
    zoom,
  }
}

/** Подставляет координаты и дату в шаблон ссылки. */
export const fillGoToLinkTemplate = (
  template: string,
  resolved: MapLocation,
  now: Date = new Date(),
): string => {
  const prevMonth = new Date(now)
  prevMonth.setMonth(prevMonth.getMonth() - 1)

  return template
    .replaceAll('{zoom}', String(resolved.zoom))
    .replaceAll('{lat}', String(resolved.latitude))
    .replaceAll('{lon}', String(resolved.longitude))
    .replaceAll('{year}', String(now.getFullYear()))
    .replaceAll('{month}', padTwoDigits(now.getMonth() + 1))
    .replaceAll('{day}', padTwoDigits(now.getDate()))
    .replaceAll('{prevYear}', String(prevMonth.getFullYear()))
    .replaceAll('{prevMonth}', padTwoDigits(prevMonth.getMonth() + 1))
}

/** Шаблон варианта источника; если варианта нет — базовый `linkTemplate`. */
export const resolveGoToLinkTemplate = (source: GoToSource, variant?: string): string => {
  if (variant && source.variants?.[variant]) return source.variants[variant]
  return source.linkTemplate
}

export const buildGoToLinkFromTemplate = (
  template: string,
  source: GoToSource,
  location: MapLocation,
  now: Date = new Date(),
): string | null => {
  const resolved = resolveMapLocationForSource(location, source)
  return fillGoToLinkTemplate(template, resolved, now)
}

export const buildGoToLink = (
  source: GoToSource,
  location: MapLocation,
  now: Date = new Date(),
  variant?: string,
): string | null =>
  buildGoToLinkFromTemplate(resolveGoToLinkTemplate(source, variant), source, location, now)

type BuildGoToLinkInput = {
  source: GoToSource
  location: MapLocation
  now?: Date
  variant?: string
}

/**
 * RORO-обёртка над `buildGoToLink` для кода, который предпочитает именованные аргументы.
 */
export const buildGoToLinkRoro = ({
  source,
  location,
  now = new Date(),
  variant,
}: BuildGoToLinkInput): string | null => buildGoToLink(source, location, now, variant)
