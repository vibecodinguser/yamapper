import type { Feature, FeatureCollection, Geometry } from 'geojson'
import { describe, expect, it, vi } from 'vitest'
import {
  calculateGeometryBounds,
  featureToLayerGeometry,
  normalizeCadastralNumber,
  parseNspdFeatures,
  searchNspdCadastralObject,
  selectBestSearchFeature,
} from '@/lib/layers/nspd_search'
import { wgs84ToMercator } from '@/lib/nspd/coordinates'

const CAD_NUMBER = '77:01:0001076:2948'

const toMercator = ([lon, lat]: [number, number]): [number, number] => wgs84ToMercator(lon, lat)

const polygonRing = (): [number, number][] => [
  [37.6, 55.75],
  [37.61, 55.75],
  [37.61, 55.76],
  [37.6, 55.76],
  [37.6, 55.75],
]

const searchFeature = ({
  id = 107887486,
  geometry = {
    type: 'Polygon',
    coordinates: [polygonRing().map(toMercator)],
  },
  cadNumber = CAD_NUMBER,
  category = 36368,
  address = 'Российская Федерация, Москва, Тверская ул',
}: {
  id?: number
  geometry?: Geometry
  cadNumber?: string
  category?: number
  address?: string
} = {}): Feature => ({
  type: 'Feature',
  id,
  geometry,
  properties: {
    category,
    categoryName: 'Земельные участки ЕГРН',
    options: {
      cad_num: cadNumber,
      cad_number: cadNumber,
      readable_address: address,
    },
  },
})

const searchPayload = (features: Feature[]): unknown => ({
  data: { type: 'FeatureCollection', features },
  meta: { total: features.length },
})

const jsonResponse = (payload: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  }) as Response

describe('normalizeCadastralNumber', () => {
  it('приводит номер с пробелами и дефисами к каноническому виду', () => {
    expect(normalizeCadastralNumber(' 77 : 01 : 0001076 : 2948 ')).toBe(CAD_NUMBER)
    expect(normalizeCadastralNumber('77-01-0001076-2948')).toBe(CAD_NUMBER)
    expect(normalizeCadastralNumber('50:20:0010101:15')).toBe('50:20:0010101:15')
  })

  it('отклоняет пустую строку и неполные номера', () => {
    expect(normalizeCadastralNumber('')).toBeNull()
    expect(normalizeCadastralNumber('77:01:0001076')).toBeNull()
    expect(normalizeCadastralNumber('Тверская улица')).toBeNull()
  })
})

describe('parseNspdFeatures и выбор совпадения', () => {
  it('достаёт FeatureCollection из обёртки data', () => {
    const features = parseNspdFeatures(searchPayload([searchFeature()]))
    expect(features).toHaveLength(1)
  })

  it('предпочитает точное совпадение номера и контур точке', () => {
    const wrong = searchFeature({ id: 1, cadNumber: '77:01:0001076:9999' })
    const exactPoint = searchFeature({
      id: 2,
      cadNumber: CAD_NUMBER,
      geometry: { type: 'Point', coordinates: [37.6, 55.75] },
    })
    const exactPolygon = searchFeature({ id: 3, cadNumber: CAD_NUMBER })

    expect(selectBestSearchFeature([wrong, exactPoint, exactPolygon], CAD_NUMBER)?.id).toBe(3)
    expect(selectBestSearchFeature([wrong], CAD_NUMBER)).toBeNull()
  })
})

describe('featureToLayerGeometry', () => {
  it('строит замкнутый полигон только по внешнему кольцу', () => {
    const feature: Feature = {
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [37.6, 55.75],
            [37.61, 55.75],
            [37.61, 55.76],
            [37.6, 55.75],
          ],
          [
            [37.602, 55.752],
            [37.603, 55.752],
            [37.603, 55.753],
            [37.602, 55.752],
          ],
        ],
      },
      properties: {},
    }

    const geometry = featureToLayerGeometry(feature)
    expect(geometry?.points).toEqual([])
    expect(geometry?.paths).toHaveLength(1)
    expect(geometry?.paths[0]?.closed).toBe(true)
    expect(geometry?.paths[0]?.coords[0]).toEqual([37.6, 55.75])
    expect(geometry?.paths[0]?.coords.at(-1)).toEqual([37.6, 55.75])
  })

  it('разворачивает MultiPolygon, линии и точки', () => {
    const feature: Feature = {
      type: 'Feature',
      geometry: {
        type: 'GeometryCollection',
        geometries: [
          {
            type: 'MultiPolygon',
            coordinates: [
              [
                [
                  [37.6, 55.75],
                  [37.61, 55.75],
                  [37.61, 55.76],
                  [37.6, 55.75],
                ],
              ],
              [
                [
                  [37.62, 55.75],
                  [37.63, 55.75],
                  [37.63, 55.76],
                  [37.62, 55.75],
                ],
              ],
            ],
          },
          {
            type: 'LineString',
            coordinates: [
              [37.6, 55.75],
              [37.61, 55.76],
            ],
          },
          { type: 'Point', coordinates: [37.6, 55.75] },
        ],
      },
      properties: {},
    }

    const geometry = featureToLayerGeometry(feature)
    expect(geometry?.paths).toHaveLength(3)
    expect(geometry?.paths.filter((path) => path.closed)).toHaveLength(2)
    expect(geometry?.paths.find((path) => !path.closed)?.coords).toHaveLength(2)
    expect(geometry?.points).toHaveLength(1)
  })
})

describe('calculateGeometryBounds', () => {
  it('считает bbox и центр по точкам и путям', () => {
    const bounds = calculateGeometryBounds({
      points: [{ id: 'p', coords: [37.5, 55.7] }],
      paths: [
        {
          id: 'l',
          closed: false,
          coords: [
            [37.7, 55.8],
            [37.6, 55.9],
          ],
        },
      ],
    })

    expect(bounds).toEqual({
      bbox: [37.5, 55.7, 37.7, 55.9],
      center: [37.6, 55.8],
    })
  })
})

describe('searchNspdCadastralObject', () => {
  it('запрашивает НСПД и возвращает контур в WGS84', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(searchPayload([searchFeature()])))

    const outcome = await searchNspdCadastralObject('77:01:0001076:2948', fetchMock)

    expect(fetchMock).toHaveBeenCalledWith(
      'https://nspd.gov.ru/api/geoportal/v2/search/geoportal?query=77%3A01%3A0001076%3A2948&thematicSearchId=1',
      expect.objectContaining({
        credentials: 'omit',
        referrer: 'https://nspd.gov.ru/map?thematic=PKK',
        referrerPolicy: 'unsafe-url',
      }),
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.result.cadNumber).toBe(CAD_NUMBER)
    expect(outcome.result.address).toBe('Российская Федерация, Москва, Тверская ул')
    expect(outcome.result.categoryName).toBe('Земельные участки ЕГРН')
    expect(outcome.result.featureCount).toBe(1)
    expect(outcome.result.geometry.paths[0]?.closed).toBe(true)
    const firstCoord = outcome.result.geometry.paths[0]?.coords[0]
    expect(firstCoord?.[0]).toBeCloseTo(37.6, 5)
    expect(firstCoord?.[1]).toBeCloseTo(55.75, 5)
    expect(outcome.result.bbox[0]).toBeCloseTo(37.6, 5)
    expect(outcome.result.bbox[1]).toBeCloseTo(55.75, 5)
    expect(outcome.result.bbox[2]).toBeCloseTo(37.61, 5)
    expect(outcome.result.bbox[3]).toBeCloseTo(55.76, 5)
    expect(outcome.result.center[0]).toBeCloseTo(37.605, 5)
    expect(outcome.result.center[1]).toBeCloseTo(55.755, 5)
  })

  it('дозапрашивает контур для точечного результата', async () => {
    const pointFeature = searchFeature({
      id: 3211136781,
      category: 36369,
      geometry: { type: 'Point', coordinates: toMercator([37.62, 55.75]) },
    })
    const contourPayload: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 3211136781,
          geometry: {
            type: 'Polygon',
            coordinates: [polygonRing().map(toMercator)],
          },
          properties: {},
        },
      ],
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(searchPayload([pointFeature])))
      .mockResolvedValueOnce(jsonResponse(contourPayload))

    const outcome = await searchNspdCadastralObject(CAD_NUMBER, fetchMock)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'https://nspd.gov.ru/api/geoportal/v1/categories/36369/geom/geojson?ids=3211136781',
    )
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.result.geometry.paths).toHaveLength(1)
    expect(outcome.result.geometry.points).toHaveLength(0)
  })

  it('оставляет точку, если контур у НСПД не нашёлся', async () => {
    const pointFeature = searchFeature({
      id: 3211136781,
      category: 36369,
      geometry: { type: 'Point', coordinates: toMercator([37.62, 55.75]) },
    })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(searchPayload([pointFeature])))
      .mockResolvedValueOnce(
        jsonResponse({ type: 'FeatureCollection', features: [] } satisfies FeatureCollection),
      )

    const outcome = await searchNspdCadastralObject(CAD_NUMBER, fetchMock)

    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.result.geometry.points).toHaveLength(1)
    expect(outcome.result.geometry.points[0]?.coords[0]).toBeCloseTo(37.62, 5)
  })

  it('не ходит в сеть при невалидном номере', async () => {
    const fetchMock = vi.fn()

    await expect(searchNspdCadastralObject('не номер', fetchMock)).resolves.toEqual({
      ok: false,
      error: 'INVALID_NUMBER',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('возвращает NOT_FOUND для пустой выдачи и 204', async () => {
    await expect(
      searchNspdCadastralObject(
        CAD_NUMBER,
        vi.fn(async () => jsonResponse(searchPayload([]))),
      ),
    ).resolves.toEqual({ ok: false, error: 'NOT_FOUND' })

    await expect(
      searchNspdCadastralObject(
        CAD_NUMBER,
        vi.fn(async () => jsonResponse(null, 204)),
      ),
    ).resolves.toEqual({ ok: false, error: 'NOT_FOUND' })
  })

  it('возвращает FAILED при ошибке HTTP', async () => {
    await expect(
      searchNspdCadastralObject(
        CAD_NUMBER,
        vi.fn(async () => jsonResponse({ message: 'blocked' }, 403)),
      ),
    ).resolves.toEqual({ ok: false, error: 'FAILED' })
  })
})
