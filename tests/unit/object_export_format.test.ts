import { describe, expect, it } from 'vitest'
import { processFile } from '@/lib/converters'
import { buildObjectExportFileName, exportObjectToText } from '@/lib/object_export/format'
import type { ExportObjectData } from '@/lib/object_export/source'

const polygonCoordinates: [number, number][][] = [
  [
    [37.6, 55.7],
    [37.7, 55.7],
    [37.7, 55.8],
    [37.6, 55.7],
  ],
]

const polygonObject = (): ExportObjectData => ({
  id: '120112715',
  title: 'Квартал',
  features: [
    {
      name: 'Квартал',
      categoryId: 'vegetation_cnt',
      geometry: {
        type: 'Polygon',
        coordinates: polygonCoordinates,
      },
    },
  ],
})

const pointAndLineObject = (): ExportObjectData => ({
  id: '1',
  title: 'Точка',
  features: [
    {
      name: 'Точка',
      categoryId: 'point_cat',
      geometry: { type: 'Point', coordinates: [37.5, 55.5] },
    },
    {
      name: 'Линия',
      categoryId: 'road',
      geometry: {
        type: 'LineString',
        coordinates: [
          [37.6, 55.6],
          [37.7, 55.7],
        ],
      },
    },
  ],
})

const parseExported = (name: string, text: string) =>
  processFile({
    name,
    buffer: new TextEncoder().encode(text).buffer,
    prepareForUpload: false,
  })

describe('object_export: форматы файлов', () => {
  it('GeoJSON содержит FeatureCollection с геометрией, названием и категорией', () => {
    const text = exportObjectToText(polygonObject(), 'geojson')
    expect(text).not.toBeNull()
    const data = JSON.parse(text ?? '') as {
      type: string
      features: Array<{
        properties: { name: string; categoryId: string }
        geometry: { type: string }
      }>
    }
    expect(data.type).toBe('FeatureCollection')
    expect(data.features).toHaveLength(1)
    expect(data.features[0]?.geometry.type).toBe('Polygon')
    expect(data.features[0]?.properties).toEqual({
      name: 'Квартал',
      categoryId: 'vegetation_cnt',
    })
  })

  it('KML содержит Placemark, имя, категорию и координаты', () => {
    const text = exportObjectToText(polygonObject(), 'kml') ?? ''
    expect(text).toContain('<kml')
    expect(text).toContain('<name>Квартал</name>')
    expect(text).toContain(
      '<ExtendedData><Data name="categoryId"><value>vegetation_cnt</value></Data></ExtendedData>',
    )
    expect(text).toContain('<Polygon>')
    expect(text).toContain('37.6,55.7')
  })

  it('GPX раскладывает полигон в трек, а точки — в wpt с именем и категорией', () => {
    const text = exportObjectToText(pointAndLineObject(), 'gpx') ?? ''
    expect(text).toContain(
      '<wpt lat="55.5" lon="37.5"><name>Точка</name><type>point_cat</type></wpt>',
    )
    expect(text).toContain(
      '<trk><name>Линия</name><type>road</type><trkseg><trkpt lat="55.6" lon="37.6"/><trkpt lat="55.7" lon="37.7"/></trkseg></trk>',
    )
  })

  it('возвращает null, если у объекта нет геометрии', () => {
    expect(exportObjectToText({ id: '1', title: null, features: [] }, 'geojson')).toBeNull()
  })

  it('строит имя файла с префиксом, id и названием объекта', () => {
    expect(
      buildObjectExportFileName({ id: '120112715', title: 'Участок дороги', format: 'kml' }),
    ).toBe('yamapper-object-120112715-Участок_дороги.kml')
    expect(buildObjectExportFileName({ id: '120112715', title: null, format: 'gpx' })).toBe(
      'yamapper-object-120112715.gpx',
    )
  })
})

describe('object_export: round-trip через загрузчик', () => {
  it('внутренний контур без имени импортируется линией без точки и подписи', async () => {
    const object: ExportObjectData = {
      id: '1',
      title: 'Клочков лес',
      features: [
        {
          name: null,
          categoryId: 'vegetation_el',
          geometry: {
            type: 'LineString',
            coordinates: [
              [39.13, 44.79],
              [39.14, 44.8],
            ],
          },
        },
      ],
    }

    for (const format of ['geojson', 'kml', 'gpx'] as const) {
      const text = exportObjectToText(object, format) ?? ''
      const result = await parseExported(`object-1-Клочков_лес.${format}`, text)
      expect(Object.keys(result.paths), format).toHaveLength(1)
      expect(Object.keys(result.points), format).toHaveLength(0)
    }
  })

  it('разорванный контур с точкой центра не создаёт точек в местах разрыва', async () => {
    const object: ExportObjectData = {
      id: '1',
      title: 'Клочков лес',
      features: [
        {
          name: 'Клочков лес',
          categoryId: 'vegetation_cnt',
          geometry: { type: 'Point', coordinates: [39.133, 44.817] },
        },
        {
          name: 'Клочков лес',
          categoryId: 'vegetation_el',
          geometry: {
            type: 'LineString',
            coordinates: [
              [39.13, 44.79],
              [39.14, 44.8],
            ],
          },
        },
        {
          name: 'Клочков лес',
          categoryId: 'vegetation_el',
          geometry: {
            type: 'LineString',
            coordinates: [
              [39.14, 44.8],
              [39.13, 44.79],
            ],
          },
        },
        {
          name: null,
          categoryId: 'vegetation_el',
          geometry: {
            type: 'LineString',
            coordinates: [
              [39.132, 44.795],
              [39.133, 44.796],
            ],
          },
        },
      ],
    }

    for (const format of ['geojson', 'kml', 'gpx'] as const) {
      const text = exportObjectToText(object, format) ?? ''
      const result = await parseExported(`object-1-Клочков_лес.${format}`, text)
      expect(Object.keys(result.paths), format).toHaveLength(4)
      const points = Object.values(result.points)
      expect(points, format).toHaveLength(1)
      expect(points[0]?.desc, format).toBe('Клочков лес')
      expect(points[0]?.coords, format).toEqual([39.133, 44.817])
    }
  })

  it('GeoJSON возвращает имя и геометрию полигона', async () => {
    const text = exportObjectToText(polygonObject(), 'geojson') ?? ''
    const result = await parseExported('object-120112715.geojson', text)

    expect(result.metadata).toContain('Квартал')
    const paths = Object.values(result.paths)
    expect(paths).toHaveLength(1)
    expect(paths[0]?.[0]).toEqual([37.6, 55.7])
    expect(paths[0]?.at(-1)).toEqual([37.6, 55.7])
    expect(Object.values(result.points)[0]?.desc).toBe('Квартал')
  })

  it('KML возвращает имя и геометрию полигона', async () => {
    const text = exportObjectToText(polygonObject(), 'kml') ?? ''
    const result = await parseExported('object-120112715.kml', text)

    expect(result.metadata).toContain('Квартал')
    const paths = Object.values(result.paths)
    expect(paths).toHaveLength(1)
    expect(paths[0]?.[0]).toEqual([37.6, 55.7])
    expect(Object.values(result.points)[0]?.desc).toBe('Квартал')
  })

  it('GPX возвращает имена и геометрию точки и линии', async () => {
    const text = exportObjectToText(pointAndLineObject(), 'gpx') ?? ''
    const result = await parseExported('object-1.gpx', text)

    expect(result.metadata).toEqual(expect.arrayContaining(['Точка', 'Линия']))
    const points = Object.values(result.points)
    const point = points.find((item) => item.desc === 'Точка')
    expect(point?.coords).toEqual([37.5, 55.5])
    expect(points.some((item) => item.desc === 'Линия')).toBe(true)
    const linePath = Object.entries(result.paths).find(
      ([id]) => result.points[id]?.desc === 'Линия',
    )?.[1]
    expect(linePath).toEqual([
      [37.6, 55.6],
      [37.7, 55.7],
    ])
  })
})
