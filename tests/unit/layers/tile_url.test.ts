import { describe, expect, it } from 'vitest'
import type { Layer, TileLayer } from '@/lib/layers/model'
import {
  buildWmsTileUrl,
  buildXyzTileUrl,
  isTileUrlAllowedByLayers,
  lonLatToWorldPixel,
  normalizeWmsVersion,
  tileMercatorBbox,
  validateWmsConfig,
  validateXyzTemplate,
  validateZoomRange,
  worldPixelToLonLat,
} from '@/lib/layers/tile_url'

describe('validateXyzTemplate', () => {
  it('принимает HTTPS-шаблон с {z}, {x} и {y}', () => {
    expect(validateXyzTemplate('https://tiles.example.com/{z}/{x}/{y}.png')).toEqual({ ok: true })
  })

  it('отклоняет пустой, невалидный и небезопасный URL', () => {
    expect(validateXyzTemplate('  ')).toEqual({ ok: false, code: 'EMPTY_URL' })
    expect(validateXyzTemplate('не url')).toEqual({ ok: false, code: 'INVALID_URL' })
    expect(validateXyzTemplate('http://tiles.example.com/{z}/{x}/{y}.png')).toEqual({
      ok: false,
      code: 'NOT_HTTPS',
    })
    expect(validateXyzTemplate('https://user:pass@tiles.example.com/{z}/{x}/{y}.png')).toEqual({
      ok: false,
      code: 'CREDENTIALS',
    })
  })

  it('требует все три плейсхолдера', () => {
    expect(validateXyzTemplate('https://tiles.example.com/{z}/{x}.png')).toEqual({
      ok: false,
      code: 'MISSING_XYZ',
    })
    expect(validateXyzTemplate('https://tiles.example.com/tile.png')).toEqual({
      ok: false,
      code: 'MISSING_XYZ',
    })
  })
})

describe('buildXyzTileUrl', () => {
  it('подставляет координаты тайла', () => {
    expect(buildXyzTileUrl('https://tiles.example.com/{z}/{x}/{y}.png', { x: 3, y: 5, z: 4 })).toBe(
      'https://tiles.example.com/4/3/5.png',
    )
  })

  it('подставляет субдомен {s}', () => {
    expect(buildXyzTileUrl('https://{s}.example.com/{z}/{x}/{y}.png', { x: 1, y: 2, z: 3 })).toBe(
      'https://a.example.com/3/1/2.png',
    )
  })

  it('возвращает null для недопустимых координат и шаблона', () => {
    const template = 'https://tiles.example.com/{z}/{x}/{y}.png'
    expect(buildXyzTileUrl(template, { x: 2, y: 0, z: 1 })).toBeNull()
    expect(buildXyzTileUrl(template, { x: -1, y: 0, z: 1 })).toBeNull()
    expect(buildXyzTileUrl(template, { x: 0.5, y: 0, z: 1 })).toBeNull()
    expect(buildXyzTileUrl(template, { x: 0, y: 0, z: 25 })).toBeNull()
    expect(buildXyzTileUrl('http://example.com/{z}/{x}/{y}', { x: 0, y: 0, z: 1 })).toBeNull()
  })
})

describe('WMS', () => {
  const base = {
    url: 'https://wms.example.com/service?token=abc',
    layers: 'ns:layer',
    version: '1.1.1' as const,
    format: 'image/png',
    crs: 'EPSG:3857' as const,
  }

  it('нормализует только поддерживаемые версии', () => {
    expect(normalizeWmsVersion('1.1.1')).toBe('1.1.1')
    expect(normalizeWmsVersion('1.3.0')).toBe('1.3.0')
    expect(normalizeWmsVersion('1.0.0')).toBeNull()
    expect(normalizeWmsVersion(undefined)).toBeNull()
  })

  it('проверяет обязательные поля и CRS', () => {
    expect(validateWmsConfig(base)).toEqual({ ok: true })
    expect(validateWmsConfig({ ...base, layers: ' ' })).toEqual({
      ok: false,
      code: 'MISSING_LAYERS',
    })
    expect(validateWmsConfig({ ...base, version: '1.0.0' })).toEqual({
      ok: false,
      code: 'INVALID_VERSION',
    })
    expect(validateWmsConfig({ ...base, format: '' })).toEqual({
      ok: false,
      code: 'EMPTY_FORMAT',
    })
    expect(validateWmsConfig({ ...base, crs: 'EPSG:4326' })).toEqual({
      ok: false,
      code: 'UNSUPPORTED_CRS',
    })
  })

  it('собирает URL GetMap и сохраняет исходные параметры', () => {
    const url = buildWmsTileUrl(base, [0, 1, 2, 3])
    expect(url).not.toBeNull()
    const parsed = new URL(url as string)
    expect(parsed.searchParams.get('token')).toBe('abc')
    expect(parsed.searchParams.get('SERVICE')).toBe('WMS')
    expect(parsed.searchParams.get('REQUEST')).toBe('GetMap')
    expect(parsed.searchParams.get('VERSION')).toBe('1.1.1')
    expect(parsed.searchParams.get('LAYERS')).toBe('ns:layer')
    expect(parsed.searchParams.get('SRS')).toBe('EPSG:3857')
    expect(parsed.searchParams.get('CRS')).toBeNull()
    expect(parsed.searchParams.get('BBOX')).toBe('0,1,2,3')
    expect(parsed.searchParams.get('WIDTH')).toBe('256')
  })

  it('в версии 1.3.0 использует CRS вместо SRS', () => {
    const url = buildWmsTileUrl({ ...base, version: '1.3.0' }, [0, 1, 2, 3])
    const parsed = new URL(url as string)
    expect(parsed.searchParams.get('VERSION')).toBe('1.3.0')
    expect(parsed.searchParams.get('CRS')).toBe('EPSG:3857')
    expect(parsed.searchParams.get('SRS')).toBeNull()
  })

  it('возвращает null на невалидной конфигурации', () => {
    expect(buildWmsTileUrl({ ...base, url: 'http://wms.example.com' }, [0, 0, 1, 1])).toBeNull()
  })
})

describe('validateZoomRange', () => {
  it('принимает пустой и корректный диапазон', () => {
    expect(validateZoomRange(undefined, undefined)).toEqual({ ok: true })
    expect(validateZoomRange(0, 24)).toEqual({ ok: true })
  })

  it('отклоняет дробные, отрицательные и перевёрнутые значения', () => {
    expect(validateZoomRange(1.5, 10)).toEqual({ ok: false, code: 'INVALID_ZOOM' })
    expect(validateZoomRange(-1, 10)).toEqual({ ok: false, code: 'INVALID_ZOOM' })
    expect(validateZoomRange(10, 5)).toEqual({ ok: false, code: 'INVALID_ZOOM' })
  })
})

describe('проекция Web Mercator', () => {
  it('центр мира даёт середину тайловой сетки', () => {
    expect(lonLatToWorldPixel([0, 0], 1, 256)).toEqual([256, 256])
    const [lon, lat] = worldPixelToLonLat([256, 256], 1, 256)
    expect(lon).toBeCloseTo(0, 6)
    expect(lat).toBeCloseTo(0, 6)
  })

  it('ограничивает широту пределами Меркатора', () => {
    const [, topY] = lonLatToWorldPixel([0, 90], 0, 256)
    const [, bottomY] = lonLatToWorldPixel([0, -90], 0, 256)
    expect(topY).toBeCloseTo(0, 5)
    expect(bottomY).toBeCloseTo(256, 5)
  })

  it('считает BBOX тайла в метрах', () => {
    const [minX, minY, maxX, maxY] = tileMercatorBbox(1, 0, 1)
    expect(minX).toBeCloseTo(0, 6)
    expect(minY).toBeCloseTo(0, 6)
    expect(maxX).toBeCloseTo(20037508.342789, 5)
    expect(maxY).toBeCloseTo(20037508.342789, 5)
  })
})

describe('isTileUrlAllowedByLayers', () => {
  const xyz: TileLayer = {
    id: 'tile-1',
    kind: 'xyz',
    name: 'Схема',
    visible: true,
    opacity: 1,
    url: 'https://{s}.tiles.example.com/{z}/{x}/{y}.png?key=abc',
    createdAt: 1,
  }
  const wms: TileLayer = {
    id: 'tile-2',
    kind: 'wms',
    name: 'WMS',
    visible: true,
    opacity: 1,
    url: 'https://wms.example.com/service?token=abc',
    wmsLayers: 'ns:layer',
    wmsVersion: '1.1.1',
    wmsFormat: 'image/png',
    wmsCrs: 'EPSG:3857',
    createdAt: 1,
  }
  const layers: Layer[] = [xyz, wms]

  it('разрешает тайлы по шаблону XYZ и базе WMS', () => {
    expect(
      isTileUrlAllowedByLayers('https://a.tiles.example.com/13/4982/2945.png?key=abc', layers),
    ).toBe(true)
    const wmsUrl = buildWmsTileUrl(
      {
        url: wms.url,
        layers: 'ns:layer',
        version: '1.1.1',
        format: 'image/png',
        crs: 'EPSG:3857',
      },
      [0, 1, 2, 3],
    )
    expect(isTileUrlAllowedByLayers(wmsUrl ?? '', layers)).toBe(true)
  })

  it('отклоняет чужие хосты, пути и небезопасные схемы', () => {
    expect(isTileUrlAllowedByLayers('https://other.example.com/13/1/2.png', layers)).toBe(false)
    expect(
      isTileUrlAllowedByLayers('https://a.tiles.example.com/13/1/2.png?key=other', layers),
    ).toBe(false)
    expect(
      isTileUrlAllowedByLayers('https://wms.example.com/other?SERVICE=WMS&REQUEST=GetMap', layers),
    ).toBe(false)
    expect(
      isTileUrlAllowedByLayers(
        'https://wms.example.com/service?SERVICE=WMS&REQUEST=GetMap&LAYERS=other',
        layers,
      ),
    ).toBe(false)
    expect(isTileUrlAllowedByLayers('http://a.tiles.example.com/13/1/2.png?key=abc', layers)).toBe(
      false,
    )
    expect(isTileUrlAllowedByLayers('не url', layers)).toBe(false)
  })
})
