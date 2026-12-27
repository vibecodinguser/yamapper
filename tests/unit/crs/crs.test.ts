import { describe, expect, it } from 'vitest'
import {
  applyCrsToResult,
  CRS_PRESETS,
  crsSelectionKey,
  findCrsPreset,
  isCrsSelectableFile,
  normalizeCrsInput,
  planNonShapefileCrs,
  planShapefileCrs,
  resultLooksLikeWgs84,
} from '@/lib/crs'
import type { ProcessResult } from '@/lib/nmap_index'

const pointResult = (coords: [number, number]): ProcessResult => ({
  paths: { object: [coords] },
  points: { object: { coords, desc: 'Точка' } },
  metadata: ['Точка'],
})

describe('CRS: ручной выбор и перепроецирование', () => {
  it('переводит Web Mercator (EPSG:3857) в WGS84', () => {
    const plan = planNonShapefileCrs({ kind: 'manual', value: 'EPSG:3857' })
    const result = applyCrsToResult(pointResult([4187572.076865048, 7509955.142338095]), plan)

    expect(result.crs).toEqual({ status: 'manual', label: 'EPSG:3857' })
    expect(result.points.object?.coords[0]).toBeCloseTo(37.6176, 6)
    expect(result.points.object?.coords[1]).toBeCloseTo(55.7558, 6)
    expect(result.paths.object?.[0]?.[0]).toBeCloseTo(37.6176, 6)
    expect(result.paths.object?.[0]?.[1]).toBeCloseTo(55.7558, 6)
  })

  it('переводит UTM 37N (EPSG:32637) в WGS84', () => {
    const plan = planNonShapefileCrs({ kind: 'manual', value: 'EPSG:32637' })
    const result = applyCrsToResult(pointResult([500000, 6190000]), plan)

    expect(result.points.object?.coords[0]).toBeCloseTo(39, 6)
    expect(result.points.object?.coords[1]).toBeCloseTo(55.855524, 5)
  })

  it('переводит СК-42 зону 7 (EPSG:28407) в WGS84', () => {
    const plan = planNonShapefileCrs({ kind: 'manual', value: 'EPSG:28407' })
    const result = applyCrsToResult(pointResult([7445000, 6180000]), plan)

    expect(result.points.object?.coords[0]).toBeCloseTo(38.122245, 5)
    expect(result.points.object?.coords[1]).toBeCloseTo(55.73957, 5)
  })

  it('принимает proj-строку и WKT', () => {
    const utm = projResultString(37)
    const plan = planNonShapefileCrs({ kind: 'manual', value: utm })
    expect(plan.report.label).toBe('proj4')
    expect(plan.transform).not.toBeNull()

    const wkt =
      'PROJCS["WGS 84 / Pseudo-Mercator",GEOGCS["WGS 84",DATUM["WGS_1984",' +
      'SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],' +
      'UNIT["degree",0.0174532925199433]],PROJECTION["Mercator_1SP"],' +
      'PARAMETER["central_meridian",0],PARAMETER["scale_factor",1],' +
      'PARAMETER["false_easting",0],PARAMETER["false_northing",0],' +
      'UNIT["metre",1]]'
    const wktPlan = planNonShapefileCrs({ kind: 'manual', value: wkt })
    expect(wktPlan.report.label).toContain('WGS 84')
    expect(wktPlan.transform).not.toBeNull()
  })

  it('WGS84 вручную не требует трансформации, но сохраняет отчёт', () => {
    const plan = planNonShapefileCrs({ kind: 'manual', value: 'EPSG:4326' })
    expect(plan.transform).toBeNull()
    expect(plan.allowOutsideWgs84).toBe(false)
    expect(plan.report).toEqual({ status: 'manual', label: 'EPSG:4326' })
  })

  it('авто для GeoJSON/WKT возвращает WGS84 без трансформации', () => {
    const plan = planNonShapefileCrs({ kind: 'auto' })
    expect(plan.report).toEqual({ status: 'wgs84', label: 'WGS 84' })
    expect(plan.transform).toBeNull()
    expect(plan.allowOutsideWgs84).toBe(false)
  })

  it('канонизирует WKT с EPSG-кодом в EPSG-определение', () => {
    const wkt =
      'PROJCS["WGS 84 / Pseudo-Mercator",GEOGCS["WGS 84",DATUM["WGS_1984",' +
      'SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],' +
      'UNIT["degree",0.0174532925199433]],PROJECTION["Mercator_1SP"],' +
      'PARAMETER["central_meridian",0],PARAMETER["scale_factor",1],' +
      'PARAMETER["false_easting",0],PARAMETER["false_northing",0],' +
      'UNIT["metre",1],AUTHORITY["EPSG","3857"]]'
    const normalized = normalizeCrsInput(wkt)
    expect(normalized.definition).toBe('EPSG:3857')
    expect(normalized.label).toContain('Pseudo-Mercator')
  })

  it('отклоняет неизвестный EPSG и мусорную proj-строку', () => {
    expect(() => normalizeCrsInput('EPSG:99999')).toThrow('не поддерживается')
    expect(() => normalizeCrsInput('не система координат')).toThrow('Не удалось разобрать')
    expect(() => normalizeCrsInput('')).toThrow('Не указана')
  })

  it('проверяет координаты результата на диапазон WGS84', () => {
    expect(resultLooksLikeWgs84(pointResult([37.6, 55.7]))).toBe(true)
    expect(resultLooksLikeWgs84(pointResult([4187572, 7509955]))).toBe(false)

    const plan = planNonShapefileCrs({ kind: 'manual', value: 'EPSG:3857' })
    expect(() => applyCrsToResult(pointResult([1e15, 1e15]), plan)).toThrow('за пределы WGS 84')
  })

  it('для shapefile без CRS разрешает WGS84 только с предупреждением', () => {
    const assumed = planShapefileCrs({
      prjTexts: [],
      coordinatesLookLikeWgs84: true,
    })
    expect(assumed.report).toEqual({
      status: 'assumed',
      label: 'WGS 84',
      warning: 'MISSING_PRJ',
    })
    expect(assumed.transform).toBeNull()

    expect(() => planShapefileCrs({ prjTexts: [], coordinatesLookLikeWgs84: false })).toThrow(
      'Выберите CRS вручную',
    )
    expect(() =>
      planShapefileCrs({ prjTexts: ['не CRS'], coordinatesLookLikeWgs84: false }),
    ).toThrow('распознать')
  })

  it('для shapefile без CRS с проекционными координатами требует ручной выбор', () => {
    const plan = planShapefileCrs({
      selection: { kind: 'manual', value: 'EPSG:3857' },
      prjTexts: [],
      coordinatesLookLikeWgs84: false,
    })
    const result = applyCrsToResult(pointResult([4187572.076865048, 7509955.142338095]), plan)
    expect(result.points.object?.coords[0]).toBeCloseTo(37.6176, 6)
  })

  it('пресеты СК и список форматов для ручного выбора', () => {
    expect(CRS_PRESETS.map((preset) => preset.definition)).toContain('EPSG:28407')
    expect(findCrsPreset('epsg:3857')?.id).toBe('web-mercator')
    expect(isCrsSelectableFile('map.zip')).toBe(true)
    expect(isCrsSelectableFile('map.geojson')).toBe(true)
    expect(isCrsSelectableFile('map.wkt')).toBe(true)
    expect(isCrsSelectableFile('track.gpx')).toBe(false)
    expect(crsSelectionKey({ kind: 'auto' })).toBe('auto')
    expect(crsSelectionKey({ kind: 'manual', value: ' EPSG:3857 ' })).toBe('manual:EPSG:3857')
  })
})

const projResultString = (zone: number): string =>
  `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`
