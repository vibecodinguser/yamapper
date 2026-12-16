import twoGisIconSvg from '@/lib/go_to/icons/2gis.svg?raw'
import bingIconSvg from '@/lib/go_to/icons/bing.svg?raw'
import copernicusIconSvg from '@/lib/go_to/icons/copernicus.svg?raw'
import etomestoIconSvg from '@/lib/go_to/icons/etomesto.svg?raw'
import googleIconSvg from '@/lib/go_to/icons/google.svg?raw'
import googleEarthIconSvg from '@/lib/go_to/icons/google_earth.svg?raw'
import hereIconSvg from '@/lib/go_to/icons/here.svg?raw'
import mapillaryIconSvg from '@/lib/go_to/icons/mapillary.svg?raw'
import nakarteIconSvg from '@/lib/go_to/icons/nakarte.svg?raw'
import nspdIconSvg from '@/lib/go_to/icons/nspd.svg?raw'
import openStreetMapIconSvg from '@/lib/go_to/icons/openstreetmap.svg?raw'
import retromapIconSvg from '@/lib/go_to/icons/retromap.svg?raw'
import stravaIconSvg from '@/lib/go_to/icons/strava.svg?raw'
import wikimapiaIconSvg from '@/lib/go_to/icons/wikimapia.svg?raw'

/**
 * Локальные SVG-иконки служб.
 *
 * Иконки вшиваются в бандл как `data:`-URL и не требуют запроса к
 * `favicon.yandex.net`: меню и настройки одинаково чётко рисуют их на
 * маленьком размере и работают без сети.
 */
const LOCAL_ICON_SVGS: Readonly<Record<string, string>> = {
  '2GIS': twoGisIconSvg,
  Bing: bingIconSvg,
  Copernicus: copernicusIconSvg,
  Etomesto: etomestoIconSvg,
  Google: googleIconSvg,
  GoogleEarth: googleEarthIconSvg,
  Here: hereIconSvg,
  Mapillary: mapillaryIconSvg,
  Nakarte: nakarteIconSvg,
  OpenStreetMap: openStreetMapIconSvg,
  Retromap: retromapIconSvg,
  Rosreestr: nspdIconSvg,
  Strava: stravaIconSvg,
  Wikimapia: wikimapiaIconSvg,
}

const localIconUrlCache = new Map<string, string>()

const toSvgDataUrl = (svg: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`

/** URL локальной SVG-иконки службы или `null`, если для неё её ещё нет. */
export const getLocalGoToSourceIconUrl = (name: string): string | null => {
  const cached = localIconUrlCache.get(name)
  if (cached) return cached

  const svg = LOCAL_ICON_SVGS[name]
  if (!svg) return null

  const url = toSvgDataUrl(svg)
  localIconUrlCache.set(name, url)
  return url
}
