import { describe, expect, it } from 'vitest'
import { buildGoToLink, buildGoToLinkRoro, resolveGoToLinkTemplate } from '@/lib/go_to/links'
import {
  GO_TO_SOURCES,
  getGoToSourceVariantKeys,
  hasGoToSourceVariants,
  LAYER_MAP_VARIANT,
  LAYER_SATELLITE_VARIANT,
} from '@/lib/go_to_sources'

const MOSCOW = { longitude: 37.6, latitude: 55.7, zoom: 12 }

describe('варианты слоя источника', () => {
  it('включает только HTTPS во всех вариантах служб', () => {
    for (const name of ['Google', 'Here', 'GoogleEarth', 'Bing', 'Mapillary', 'Strava']) {
      for (const template of Object.values(GO_TO_SOURCES[name].variants ?? {})) {
        expect(template).toMatch(/^https:\/\//u)
      }
    }
  })

  it('считает спутник слоем по умолчанию у всех служб с выбором', () => {
    const withVariants = Object.entries(GO_TO_SOURCES).filter(
      ([, source]) => Object.keys(source.variants ?? {}).length > 1,
    )

    expect(withVariants.length).toBeGreaterThan(0)
    for (const [name, source] of withVariants) {
      expect({ name, defaultVariant: source.defaultVariant }).toEqual({
        name,
        defaultVariant: LAYER_SATELLITE_VARIANT,
      })
      expect(source.variants?.[LAYER_SATELLITE_VARIANT]).toBeTruthy()
    }
  })

  describe('Google', () => {
    const SATELLITE_LINK =
      'https://www.google.com/maps/@?api=1&map_action=map&center=55.7,37.6&zoom=12&basemap=satellite'
    const MAP_LINK =
      'https://www.google.com/maps/@?api=1&map_action=map&center=55.7,37.6&zoom=12&basemap=roadmap'

    it('без варианта строит ссылку по базовому шаблону', () => {
      expect(buildGoToLink(GO_TO_SOURCES.Google, MOSCOW)).toBe(SATELLITE_LINK)
    })

    it('строит ссылку на спутник', () => {
      expect(buildGoToLink(GO_TO_SOURCES.Google, MOSCOW, new Date(), LAYER_SATELLITE_VARIANT)).toBe(
        SATELLITE_LINK,
      )
    })

    it('строит ссылку на схему с явным слоем', () => {
      // Слой задаётся `basemap`: без него Google Maps восстанавливает последний
      // использованный в браузере слой, и схема открывалась спутником.
      expect(buildGoToLink(GO_TO_SOURCES.Google, MOSCOW, new Date(), LAYER_MAP_VARIANT)).toBe(
        MAP_LINK,
      )
    })

    it('передаёт вариант через RORO-обёртку', () => {
      expect(
        buildGoToLinkRoro({
          source: GO_TO_SOURCES.Google,
          location: MOSCOW,
          variant: LAYER_MAP_VARIANT,
        }),
      ).toBe(MAP_LINK)
    })
  })

  describe('Here', () => {
    it('задаёт слой параметром t из документированного формата share-ссылок', () => {
      expect(buildGoToLink(GO_TO_SOURCES.Here, MOSCOW, new Date(), LAYER_SATELLITE_VARIANT)).toBe(
        'https://wego.here.com/?map=55.7,37.6,12&t=satellite&x=ep',
      )
      expect(buildGoToLink(GO_TO_SOURCES.Here, MOSCOW, new Date(), LAYER_MAP_VARIANT)).toBe(
        'https://wego.here.com/?map=55.7,37.6,12&t=normal&x=ep',
      )
    })
  })

  describe('Bing', () => {
    it('задаёт тип карты параметром style', () => {
      expect(buildGoToLink(GO_TO_SOURCES.Bing, MOSCOW, new Date(), LAYER_SATELLITE_VARIANT)).toBe(
        'https://bing.com/maps/default.aspx?cp=55.7~37.6&lvl=12&style=h',
      )
      expect(buildGoToLink(GO_TO_SOURCES.Bing, MOSCOW, new Date(), LAYER_MAP_VARIANT)).toBe(
        'https://bing.com/maps/default.aspx?cp=55.7~37.6&lvl=12&style=r',
      )
    })
  })

  describe('Mapillary', () => {
    it('задаёт подложку параметром mapStyle', () => {
      expect(
        buildGoToLink(GO_TO_SOURCES.Mapillary, MOSCOW, new Date(), LAYER_SATELLITE_VARIANT),
      ).toBe(
        'https://www.mapillary.com/app/?focus=map&lat=55.7&lng=37.6&z=12&mapStyle=Esri+satellite',
      )
      expect(buildGoToLink(GO_TO_SOURCES.Mapillary, MOSCOW, new Date(), LAYER_MAP_VARIANT)).toBe(
        'https://www.mapillary.com/app/?focus=map&lat=55.7&lng=37.6&z=12&mapStyle=Esri+navigation',
      )
    })
  })

  describe('Strava', () => {
    it('задаёт стиль параметром style, координаты оставляет в hash', () => {
      const satellite = buildGoToLink(
        GO_TO_SOURCES.Strava,
        MOSCOW,
        new Date(),
        LAYER_SATELLITE_VARIANT,
      )
      const map = buildGoToLink(GO_TO_SOURCES.Strava, MOSCOW, new Date(), LAYER_MAP_VARIANT)

      expect(satellite).toContain('style=satellite')
      expect(map).toContain('style=standard')
      expect(satellite).toContain('#12/55.7/37.6')
      expect(map).toContain('#12/55.7/37.6')
    })
  })

  describe('Google Earth', () => {
    it('открывает и снимок, и схему в самом Google Earth', () => {
      const satellite = buildGoToLink(
        GO_TO_SOURCES.GoogleEarth,
        MOSCOW,
        new Date(),
        LAYER_SATELLITE_VARIANT,
      )
      const map = buildGoToLink(GO_TO_SOURCES.GoogleEarth, MOSCOW, new Date(), LAYER_MAP_VARIANT)

      // Оба режима остаются на earth.google.com: режим задаёт параметр `data`.
      expect(satellite).toBe(
        'https://earth.google.com/web/@55.7,37.6,0a,1500d,35y,0h,0t,0r/data=CgRCAggBOgMKATBCAggA',
      )
      expect(map).toBe(
        'https://earth.google.com/web/@55.7,37.6,0a,1500d,35y,0h,0t,0r/data=CgRCAggCOgMKATBCAggA',
      )
      expect(map).toContain('earth.google.com')
      expect(map).not.toBe(satellite)
    })
  })

  it('откатывается к базовому шаблону на незнакомом варианте', () => {
    const template = resolveGoToLinkTemplate(GO_TO_SOURCES.Google, 'unknown')
    expect(template).toBe(GO_TO_SOURCES.Google.linkTemplate)
  })

  it('не добавляет вариантов службам без них', () => {
    expect(resolveGoToLinkTemplate(GO_TO_SOURCES['2GIS'], LAYER_MAP_VARIANT)).toBe(
      GO_TO_SOURCES['2GIS'].linkTemplate,
    )
  })

  it('определяет службы с выбором слоя', () => {
    expect(hasGoToSourceVariants('Google')).toBe(true)
    expect(hasGoToSourceVariants('Here')).toBe(true)
    expect(hasGoToSourceVariants('Bing')).toBe(true)
    expect(hasGoToSourceVariants('Mapillary')).toBe(true)
    expect(hasGoToSourceVariants('Strava')).toBe(true)
    expect(hasGoToSourceVariants('GoogleEarth')).toBe(true)
    expect(hasGoToSourceVariants('2GIS')).toBe(false)
    expect(getGoToSourceVariantKeys('GoogleEarth')).toEqual([
      LAYER_SATELLITE_VARIANT,
      LAYER_MAP_VARIANT,
    ])
    expect(getGoToSourceVariantKeys('Here')).toEqual([LAYER_SATELLITE_VARIANT, LAYER_MAP_VARIANT])
    expect(getGoToSourceVariantKeys('Bing')).toEqual([LAYER_SATELLITE_VARIANT, LAYER_MAP_VARIANT])
    expect(getGoToSourceVariantKeys('Mapillary')).toEqual([
      LAYER_SATELLITE_VARIANT,
      LAYER_MAP_VARIANT,
    ])
    expect(getGoToSourceVariantKeys('2GIS')).toEqual([])
  })
})
