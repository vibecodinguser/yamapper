import { describe, expect, it } from 'vitest'
import { buildObjectExportFileName, exportObjectToText } from '@/lib/notebook_export/object_export'
import type { NotebookExportObjectData } from '@/lib/notebook_export/object_source'

const polygonObject = (): NotebookExportObjectData => ({
  id: '120112715',
  title: 'Квартал',
  features: [
    {
      name: 'Квартал',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [37.6, 55.7],
            [37.7, 55.7],
            [37.7, 55.8],
            [37.6, 55.7],
          ],
        ],
      },
    },
  ],
})

describe('notebook_export: экспорт объекта', () => {
  it('GeoJSON содержит FeatureCollection с геометрией и названием', () => {
    const text = exportObjectToText(polygonObject(), 'geojson')
    expect(text).not.toBeNull()
    const data = JSON.parse(text ?? '') as {
      type: string
      features: Array<{ properties: { name: string }; geometry: { type: string } }>
    }
    expect(data.type).toBe('FeatureCollection')
    expect(data.features).toHaveLength(1)
    expect(data.features[0]?.geometry.type).toBe('Polygon')
    expect(data.features[0]?.properties.name).toBe('Квартал')
  })

  it('KML содержит Placemark, имя и координаты', () => {
    const text = exportObjectToText(polygonObject(), 'kml') ?? ''
    expect(text).toContain('<kml')
    expect(text).toContain('<name>Квартал</name>')
    expect(text).toContain('<Polygon>')
    expect(text).toContain('37.6,55.7')
  })

  it('GPX раскладывает полигон в трек, а точки — в wpt', () => {
    const object: NotebookExportObjectData = {
      id: '1',
      title: 'Точка',
      features: [
        { name: 'Точка', geometry: { type: 'Point', coordinates: [37.5, 55.5] } },
        {
          name: 'Линия',
          geometry: {
            type: 'LineString',
            coordinates: [
              [37.6, 55.6],
              [37.7, 55.7],
            ],
          },
        },
      ],
    }
    const text = exportObjectToText(object, 'gpx') ?? ''
    expect(text).toContain('<wpt lat="55.5" lon="37.5"/>')
    expect(text).toContain(
      '<trk><trkseg><trkpt lat="55.6" lon="37.6"/><trkpt lat="55.7" lon="37.7"/></trkseg></trk>',
    )
  })

  it('возвращает null, если у объекта нет геометрии', () => {
    expect(exportObjectToText({ id: '1', title: null, features: [] }, 'geojson')).toBeNull()
  })

  it('строит имя файла с id и названием объекта', () => {
    expect(
      buildObjectExportFileName({ id: '120112715', title: 'Участок дороги', format: 'kml' }),
    ).toBe('object-120112715-Участок_дороги.kml')
    expect(buildObjectExportFileName({ id: '120112715', title: null, format: 'gpx' })).toBe(
      'object-120112715.gpx',
    )
  })
})
