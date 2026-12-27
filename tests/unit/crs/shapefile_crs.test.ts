import { describe, expect, it } from 'vitest'
import { processFile } from '@/lib/converters'
import { ProcessingError } from '@/lib/errors'
import { createShapefileFixture, createZipBuffer } from '@/tests/fixtures/shapefile_fixtures'

const expectCrsError = async (run: () => Promise<unknown>, messageIncludes: string) => {
  try {
    await run()
    expect.fail('Ожидалась ProcessingError')
  } catch (error) {
    expect(error).toBeInstanceOf(ProcessingError)
    expect((error as ProcessingError).message).toContain(messageIncludes)
  }
}

describe('CRS: shapefile', () => {
  it('читает .prj и перепроецирует shapefile из Web Mercator', async () => {
    const result = await processFile({
      name: 'point_3857_shapefile.zip',
      buffer: await createShapefileFixture('point_3857_shapefile.zip'),
    })

    expect(result.crs).toMatchObject({ status: 'detected', definition: 'EPSG:3857' })
    expect(result.crs?.label).toContain('Pseudo-Mercator')
    const point = Object.values(result.points)[0]
    expect(point?.coords[0]).toBeCloseTo(37.6176, 6)
    expect(point?.coords[1]).toBeCloseTo(55.7558, 6)
    expect(Object.values(result.paths)[0]?.[0]?.[0]).toBeCloseTo(37.6176, 6)
  })

  it('без .prj с проекционными координатами требует выбор CRS', async () => {
    const buffer = await createShapefileFixture('point_3857_no_prj_shapefile.zip')
    await expectCrsError(
      () => processFile({ name: 'point_3857_no_prj_shapefile.zip', buffer }),
      'Выберите CRS вручную',
    )
  })

  it('manual CRS перепроецирует shapefile без .prj', async () => {
    const result = await processFile({
      name: 'point_3857_no_prj_shapefile.zip',
      buffer: await createShapefileFixture('point_3857_no_prj_shapefile.zip'),
      crs: { kind: 'manual', value: 'EPSG:3857' },
    })

    expect(result.crs).toEqual({ status: 'manual', label: 'EPSG:3857' })
    const point = Object.values(result.points)[0]
    expect(point?.coords[0]).toBeCloseTo(37.6176, 6)
    expect(point?.coords[1]).toBeCloseTo(55.7558, 6)
  })

  it('без .prj, но с координатами WGS84 принимает WGS84 и предупреждает', async () => {
    const result = await processFile({
      name: 'point_shapefile.zip',
      buffer: await createShapefileFixture('point_shapefile.zip'),
    })

    expect(result.crs).toEqual({
      status: 'assumed',
      label: 'WGS 84',
      warning: 'MISSING_PRJ',
    })
    expect(Object.values(result.points)[0]?.coords).toEqual([37.6176, 55.7558])
  })

  it('нераспознанный .prj даёт предупреждение, а не тихий выбор', async () => {
    const result = await processFile({
      name: 'point_bad_prj_shapefile.zip',
      buffer: await createShapefileFixture('point_bad_prj_shapefile.zip'),
    })

    expect(result.crs).toEqual({
      status: 'assumed',
      label: 'WGS 84',
      warning: 'UNRECOGNIZED_PRJ',
    })
  })
})

describe('CRS: GeoJSON и WKT с указанной CRS', () => {
  const webMercatorPoint = [4187572.076865048, 7509955.142338095]

  it('GeoJSON с проекционными координатами перепроецируется по ручной CRS', async () => {
    const buffer = new TextEncoder()
      .encode(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: webMercatorPoint },
              properties: { name: 'Проекционная' },
            },
          ],
        }),
      )
      .buffer.slice(0) as ArrayBuffer

    await expectCrsError(
      () => processFile({ name: 'projected.geojson', buffer }),
      'вне диапазона [-180, 180]',
    )

    const result = await processFile({
      name: 'projected.geojson',
      buffer,
      crs: { kind: 'manual', value: 'EPSG:3857' },
    })
    expect(result.crs).toEqual({ status: 'manual', label: 'EPSG:3857' })
    const point = Object.values(result.points)[0]
    expect(point?.coords[0]).toBeCloseTo(37.6176, 6)
    expect(point?.coords[1]).toBeCloseTo(55.7558, 6)
  })

  it('GeoJSON из ZIP тоже перепроецируется по ручной CRS', async () => {
    const buffer = await createZipBuffer({
      'data.geojson': JSON.stringify({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: webMercatorPoint },
            properties: { name: 'Из ZIP' },
          },
        ],
      }),
    })

    const result = await processFile({
      name: 'projected.zip',
      buffer,
      crs: { kind: 'manual', value: 'EPSG:3857' },
    })
    const point = Object.values(result.points)[0]
    expect(point?.coords[0]).toBeCloseTo(37.6176, 6)
    expect(point?.coords[1]).toBeCloseTo(55.7558, 6)
  })

  it('WKT с проекционными координатами перепроецируется по ручной CRS', async () => {
    const wkt = `POINT (${webMercatorPoint[0]} ${webMercatorPoint[1]})\n`
    const buffer = new TextEncoder().encode(wkt).buffer.slice(0) as ArrayBuffer

    await expectCrsError(
      () => processFile({ name: 'projected.wkt', buffer }),
      'вне диапазона [-180, 180)',
    )

    const result = await processFile({
      name: 'projected.wkt',
      buffer,
      crs: { kind: 'manual', value: 'EPSG:3857' },
    })
    const point = Object.values(result.points)[0]
    expect(point?.coords[0]).toBeCloseTo(37.6176, 6)
    expect(point?.coords[1]).toBeCloseTo(55.7558, 6)
  })

  it('GeoJSON без ручной CRS получает отчёт WGS84', async () => {
    const buffer = new TextEncoder()
      .encode(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [37.6, 55.7] },
              properties: {},
            },
          ],
        }),
      )
      .buffer.slice(0) as ArrayBuffer

    const result = await processFile({ name: 'plain.geojson', buffer })
    expect(result.crs).toEqual({ status: 'wgs84', label: 'WGS 84' })
  })
})
