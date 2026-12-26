import { describe, expect, it } from 'vitest'
import { processGeoJsonData } from '@/lib/converters/geojson'
import { processGpx, processKml } from '@/lib/converters/individual_format_processors'
import type { NmapIndex } from '@/lib/nmap_index'
import {
  buildExportFileName,
  buildNotebookCoordinateText,
  exportNotebookToText,
  extractNotebookObjects,
  selectNotebookObjects,
  serializeNotebookGpx,
  serializeNotebookKml,
} from '@/lib/notebook_export'

const polygonCoords = [
  [37.6, 55.7],
  [37.7, 55.7],
  [37.7, 55.8],
  [37.6, 55.7],
]

const lineCoords = [
  [37.5, 55.6],
  [37.6, 55.65],
  [37.7, 55.7],
]

const makeIndex = (): NmapIndex => ({
  paths: {
    polygon: polygonCoords,
    line: lineCoords,
  },
  points: {
    polygon: { coords: [37.66, 55.73], desc: 'Квартал' },
    line: { coords: [37.5, 55.6], desc: 'Дорога' },
    pointOnly: { coords: [37.4, 55.5], desc: 'Точка' },
  },
})

const textBuffer = (text: string): ArrayBuffer =>
  new TextEncoder().encode(text).buffer.slice(0) as ArrayBuffer

describe('notebook_export: выбор объектов', () => {
  it('разбирает пути и точечные объекты, определяя полигон, линию и точку', () => {
    const objects = extractNotebookObjects(makeIndex())

    expect(objects.map((object) => [object.id, object.name, object.geometry.type])).toEqual([
      ['polygon', 'Квартал', 'Polygon'],
      ['line', 'Дорога', 'LineString'],
      ['pointOnly', 'Точка', 'Point'],
    ])
  })

  it('выбирает один объект по id или по названию, а без id — всю запись', () => {
    const index = makeIndex()

    expect(selectNotebookObjects(index, { objectId: 'line' }).map((object) => object.id)).toEqual([
      'line',
    ])
    expect(
      selectNotebookObjects(index, { objectId: 'unknown-id', title: 'Точка' }).map(
        (object) => object.id,
      ),
    ).toEqual(['pointOnly'])
    expect(selectNotebookObjects(index).map((object) => object.id)).toHaveLength(3)
    expect(selectNotebookObjects(index, { objectId: 'missing' })).toEqual([])
  })
})

describe('notebook_export: форматы файлов', () => {
  it('GeoJSON проходит обратный импорт с названиями и геометрией', () => {
    const index = makeIndex()
    const text = exportNotebookToText(index, { format: 'geojson' })
    expect(text).not.toBeNull()

    const data = JSON.parse(text ?? '') as Parameters<typeof processGeoJsonData>[0]['data']
    expect(data.type).toBe('FeatureCollection')
    if (data.type === 'FeatureCollection') {
      expect(data.features.map((feature) => feature.properties?.name)).toEqual([
        'Квартал',
        'Дорога',
        'Точка',
      ])
      expect(data.features.map((feature) => feature.geometry.type)).toEqual([
        'Polygon',
        'LineString',
        'Point',
      ])
    }

    const result = processGeoJsonData({ data, fileDesc: 'notebook.geojson' })
    expect(Object.values(result.paths)).toHaveLength(3)
    expect(Object.values(result.points).map((point) => point.desc)).toEqual([
      'Квартал',
      'Дорога',
      'Точка',
    ])
    expect(Object.values(result.paths)[0]).toEqual(polygonCoords)
    expect(Object.values(result.paths)[1]).toEqual(lineCoords)
  })

  it('KML проходит обратный импорт с названиями и геометрией', async () => {
    const index = makeIndex()
    const text = exportNotebookToText(index, { format: 'kml', collectionName: '2026-12-26' })
    expect(text).not.toBeNull()
    expect(text).toContain('<kml xmlns="http://www.opengis.net/kml/2.2">')

    const result = await processKml({
      buffer: textBuffer(text ?? ''),
      fileDesc: 'notebook.kml',
    })
    expect(Object.values(result.paths)).toHaveLength(3)
    expect(
      Object.values(result.points)
        .map((point) => point.desc)
        .sort(),
    ).toEqual(['Дорога', 'Квартал', 'Точка'].sort())
    const polygon = Object.values(result.paths).find((path) => path.length === polygonCoords.length)
    expect(polygon).toEqual(polygonCoords)
  })

  it('GPX выгружает точки как wpt, а линии и полигоны — как trk', async () => {
    const index = makeIndex()
    const text = exportNotebookToText(index, { format: 'gpx' })
    expect(text).not.toBeNull()
    expect(text).toContain('<wpt lat="55.5" lon="37.4"><name>Точка</name></wpt>')
    expect(text).toContain('<trk><name>Дорога</name><trkseg>')
    expect(text).toContain('<trk><name>Квартал</name><trkseg>')

    const result = await processGpx({
      buffer: textBuffer(text ?? ''),
      fileDesc: 'notebook.gpx',
    })
    expect(
      Object.values(result.points)
        .map((point) => point.desc)
        .sort(),
    ).toEqual(['Дорога', 'Квартал', 'Точка'].sort())
    const line = Object.values(result.paths).find((path) => path.length === lineCoords.length)
    expect(line).toEqual(lineCoords)
  })

  it('экранирует XML в названиях объектов', () => {
    const objects = [
      {
        id: '1',
        name: 'A & B <test>',
        coordinates: [[37, 55]],
        geometry: { type: 'Point' as const, coordinates: [37, 55] as [number, number] },
      },
    ]

    expect(serializeNotebookKml(objects)).toContain('A &amp; B &lt;test&gt;')
    expect(serializeNotebookGpx(objects)).toContain('A &amp; B &lt;test&gt;')
  })

  it('возвращает null, если выбранных объектов нет', () => {
    expect(exportNotebookToText(makeIndex(), { format: 'geojson', objectId: 'missing' })).toBeNull()
    expect(exportNotebookToText(null, { format: 'kml' })).toBeNull()
  })
})

describe('notebook_export: координаты и имя файла', () => {
  it('копирует координаты выбранного объекта построчно', () => {
    expect(buildNotebookCoordinateText(makeIndex(), { objectId: 'line' })).toBe(
      '37.5, 55.6\n37.6, 55.65\n37.7, 55.7',
    )
    expect(buildNotebookCoordinateText(makeIndex(), { objectId: 'pointOnly' })).toBe('37.4, 55.5')
    expect(buildNotebookCoordinateText(makeIndex(), { objectId: 'missing' })).toBe('')
  })

  it('собирает безопасное имя файла с датой и названием объекта', () => {
    expect(buildExportFileName({ date: '2026-12-26', format: 'geojson' })).toBe(
      'notebook-2026-12-26.geojson',
    )
    expect(
      buildExportFileName({
        date: '2026-12-26',
        format: 'kml',
        objectName: 'Квартал / 1',
      }),
    ).toBe('notebook-2026-12-26-Квартал_1.kml')
    expect(buildExportFileName({ format: 'gpx' })).toBe('notebook-notebook.gpx')
  })
})
