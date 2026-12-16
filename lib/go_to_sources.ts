import { getLocalGoToSourceIconUrl } from '@/lib/go_to/service_icons'
import { getGoToSourceDisplayName as getLocalizedGoToSourceName } from '@/lib/i18n'
import type { Locale } from '@/lib/i18n/locale.types'

export type GoToSource = {
  linkTemplate: string
  /**
   * Альтернативные шаблоны той же службы (например, спутник и схема Google).
   * Ключи задают порядок пунктов в выпадающем списке.
   */
  variants?: Readonly<Record<string, string>>
  /** Вариант, который открывается, пока пользователь не выбрал другой. */
  defaultVariant?: string
  maxZoom?: number
  convert?: boolean
  countZoom?: readonly [number, number]
  iconUrl?: string
  iconDomain?: string
  displayName?: string
}

/** Спутниковый снимок — слой по умолчанию у служб с выбором. */
export const LAYER_SATELLITE_VARIANT = 'satellite'
/** Схема без слоя снимков. */
export const LAYER_MAP_VARIANT = 'map'

/** Варианты слоя в порядке пунктов выпадающего списка. */
export const LAYER_VARIANTS = [LAYER_SATELLITE_VARIANT, LAYER_MAP_VARIANT] as const

export type LayerVariant = (typeof LAYER_VARIANTS)[number]

/**
 * Порядок ключей задаёт порядок источников по умолчанию в меню и настройках.
 */
export const GO_TO_SOURCES: Record<string, GoToSource> = {
  Rosreestr: {
    linkTemplate:
      'https://nspd.gov.ru/map?thematic=PKK&coordinate_x={lon}&coordinate_y={lat}&zoom={zoom}&theme_id=1&baseLayerId=36347&is_copy_url=true&active_layers=36048',
    maxZoom: 20,
    convert: true,
    displayName: 'Портал НСПД',
  },
  '2GIS': {
    linkTemplate: 'https://2gis.ru/center?m={lon}%2C{lat}%2F{zoom}',
    displayName: '2GIS',
  },
  Google: {
    // Ссылки строятся через официальный Maps URLs API:
    //   /maps/@?api=1&map_action=map&center={lat},{lon}&zoom={zoom}&basemap=…
    // `basemap` принимает `roadmap` (схема, по умолчанию), `satellite` и
    // `terrain`. Без него Google не задаёт слой, а восстанавливает последний
    // использованный в браузере — после спутника «Карта» открывала снимок.
    // Спутник остаётся слоем по умолчанию: так ссылка вела себя до выбора слоя.
    linkTemplate:
      'https://www.google.com/maps/@?api=1&map_action=map&center={lat},{lon}&zoom={zoom}&basemap=satellite',
    variants: {
      [LAYER_SATELLITE_VARIANT]:
        'https://www.google.com/maps/@?api=1&map_action=map&center={lat},{lon}&zoom={zoom}&basemap=satellite',
      [LAYER_MAP_VARIANT]:
        'https://www.google.com/maps/@?api=1&map_action=map&center={lat},{lon}&zoom={zoom}&basemap=roadmap',
    },
    defaultVariant: LAYER_SATELLITE_VARIANT,
    displayName: 'Google Maps',
  },
  OpenStreetMap: {
    linkTemplate: 'https://www.openstreetmap.org/#map={zoom}/{lat}/{lon}',
    displayName: 'OpenStreetMap',
  },
  Nakarte: {
    linkTemplate: 'https://nakarte.me/#m={zoom}/{lat}/{lon}&l=S/K',
    displayName: 'Nakarte',
  },
  Wikimapia: {
    linkTemplate: 'https://wikimapia.org/#lang=ru&lat={lat}&lon={lon}&z={zoom}&m=w',
    displayName: 'Wikimapia',
  },
  Retromap: {
    linkTemplate: 'https://retromap.ru/m.html#l=0120090&z={zoom}&y={lat}&x={lon}',
    displayName: 'Retromap',
  },
  GoogleEarth: {
    // Оба режима открываются в самом Google Earth: спутник и схема задаются
    // параметром `data` (protobuf режима базовой карты) — `…AggB…` включает
    // снимок, `…AggC…` — схему. Раньше «Карта» уводила в Google Maps, но выбор
    // слоя Google Earth должен оставаться внутри Google Earth.
    linkTemplate:
      'https://earth.google.com/web/@{lat},{lon},0a,1500d,35y,0h,0t,0r/data=CgRCAggBOgMKATBCAggA',
    variants: {
      [LAYER_SATELLITE_VARIANT]:
        'https://earth.google.com/web/@{lat},{lon},0a,1500d,35y,0h,0t,0r/data=CgRCAggBOgMKATBCAggA',
      [LAYER_MAP_VARIANT]:
        'https://earth.google.com/web/@{lat},{lon},0a,1500d,35y,0h,0t,0r/data=CgRCAggCOgMKATBCAggA',
    },
    defaultVariant: LAYER_SATELLITE_VARIANT,
    displayName: 'Google Earth',
    maxZoom: 21,
  },
  Bing: {
    // Bing Maps принимает тип карты параметром `style` из документированного
    // формата `default.aspx`: `h` — спутник с подписями, `r` — схема.
    // Домен без `www`: с ним Bing отвечает редиректом на тот же адрес.
    linkTemplate: 'https://bing.com/maps/default.aspx?cp={lat}~{lon}&lvl={zoom}&style=h',
    variants: {
      [LAYER_SATELLITE_VARIANT]:
        'https://bing.com/maps/default.aspx?cp={lat}~{lon}&lvl={zoom}&style=h',
      [LAYER_MAP_VARIANT]: 'https://bing.com/maps/default.aspx?cp={lat}~{lon}&lvl={zoom}&style=r',
    },
    defaultVariant: LAYER_SATELLITE_VARIANT,
    displayName: 'Bing Maps',
  },
  Mapillary: {
    // Mapillary выбирает подложку параметром `mapStyle`: `Esri satellite` —
    // спутник, `Esri navigation` — схема. В URL плюс кодирует пробел.
    linkTemplate:
      'https://www.mapillary.com/app/?focus=map&lat={lat}&lng={lon}&z={zoom}&mapStyle=Esri+satellite',
    variants: {
      [LAYER_SATELLITE_VARIANT]:
        'https://www.mapillary.com/app/?focus=map&lat={lat}&lng={lon}&z={zoom}&mapStyle=Esri+satellite',
      [LAYER_MAP_VARIANT]:
        'https://www.mapillary.com/app/?focus=map&lat={lat}&lng={lon}&z={zoom}&mapStyle=Esri+navigation',
    },
    defaultVariant: LAYER_SATELLITE_VARIANT,
    displayName: 'Mapillary',
  },
  Strava: {
    // Strava перевела heatmap на новый формат: стиль задаётся параметром
    // `style` (`satellite` — снимок, `standard` — схема), а координаты и зум
    // живут в hash `#zoom/lat/lon`. Старый `#zoom/lat/lon` без `style`
    // редиректит сюда же, поэтому ссылка строится сразу в новом виде.
    linkTemplate:
      'https://www.strava.com/maps?sport=All&style=satellite&terrain=false&labels=true&poi=true&cPhotos=true&3d=false#{zoom}/{lat}/{lon}',
    variants: {
      [LAYER_SATELLITE_VARIANT]:
        'https://www.strava.com/maps?sport=All&style=satellite&terrain=false&labels=true&poi=true&cPhotos=true&3d=false#{zoom}/{lat}/{lon}',
      [LAYER_MAP_VARIANT]:
        'https://www.strava.com/maps?sport=All&style=standard&terrain=false&labels=true&poi=true&cPhotos=true&3d=false#{zoom}/{lat}/{lon}',
    },
    defaultVariant: LAYER_SATELLITE_VARIANT,
    displayName: 'Strava Heatmap',
  },
  Here: {
    // Слой HERE WeGo задаётся параметром `t` из документированного формата
    // share-ссылок: `t=satellite` включает снимок, `t=normal` — схему.
    // Параметр `,satellite` в конце `map=` HERE игнорирует, поэтому раньше
    // выбор слоя не работал.
    linkTemplate: 'https://wego.here.com/?map={lat},{lon},{zoom}&t=satellite&x=ep',
    variants: {
      [LAYER_SATELLITE_VARIANT]: 'https://wego.here.com/?map={lat},{lon},{zoom}&t=satellite&x=ep',
      [LAYER_MAP_VARIANT]: 'https://wego.here.com/?map={lat},{lon},{zoom}&t=normal&x=ep',
    },
    defaultVariant: LAYER_SATELLITE_VARIANT,
    displayName: 'Here Maps',
  },
  Etomesto: {
    linkTemplate: 'https://etomesto.com/map-index/?x={lon}&y={lat}',
    displayName: 'ЭтоМесто',
  },
  Copernicus: {
    linkTemplate: 'https://browser.dataspace.copernicus.eu/?lat={lat}&lng={lon}&zoom={zoom}',
    displayName: 'Copernicus',
  },
}

export const GO_TO_SOURCE_NAMES = Object.keys(GO_TO_SOURCES)

/** Ключи вариантов службы в порядке пунктов выпадающего списка. */
export const getGoToSourceVariantKeys = (name: string): string[] =>
  Object.keys(GO_TO_SOURCES[name]?.variants ?? {})

/** Есть ли у службы выбор слоя (два и более варианта). */
export const hasGoToSourceVariants = (name: string): boolean =>
  getGoToSourceVariantKeys(name).length > 1

export const getGoToSourceDisplayName = (name: string, locale?: Locale): string => {
  if (locale) return getLocalizedGoToSourceName(name, locale)
  const source = GO_TO_SOURCES[name]
  return source?.displayName ?? name
}

export const getGoToSourceIconUrl = (name: string): string => {
  const source = GO_TO_SOURCES[name]
  if (!source) return ''

  const localIconUrl = getLocalGoToSourceIconUrl(name)
  if (localIconUrl) return localIconUrl

  if (source.iconUrl)
    return source.iconUrl.startsWith('//') ? `https:${source.iconUrl}` : source.iconUrl

  const domain = source.iconDomain ?? source.linkTemplate.match(/:\/\/([^/]+)/)?.[1] ?? ''

  return `https://favicon.yandex.net/favicon/${domain}?stub=1`
}
