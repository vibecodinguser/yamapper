import proj4 from 'proj4'
import { ERR_SHAPEFILE, ProcessingError } from '@/lib/errors'
import type { NmapPoint, ProcessResult } from '@/lib/nmap_index'
import './presets'
import type { CrsReport, CrsSelection, CrsTransform } from './types'

export { CRS_PRESETS, findCrsPreset } from './presets'
export type { CrsPreset, CrsReport, CrsSelection, CrsTransform } from './types'

export type NormalizedCrs = {
  definition: string
  label: string
  isWgs84: boolean
}

export type CrsPlan = {
  report: CrsReport
  transform: CrsTransform | null
  /** Валидаторам можно не проверять диапазон WGS84: координаты ещё в исходной CRS. */
  allowOutsideWgs84: boolean
  /** Нужно проверить итоговые координаты, даже если трансформации не было. */
  validateResult: boolean
}

export const AUTO_CRS: CrsSelection = { kind: 'auto' }

export const crsSelectionKey = (selection?: CrsSelection): string => {
  if (!selection || selection.kind === 'auto') return 'auto'
  return `manual:${selection.value.trim()}`
}

/** Ручной выбор имеет смысл для форматов, где координаты могут быть не в WGS84. */
export const isCrsSelectableFile = (fileName: string): boolean => {
  const extension = fileName.toLowerCase().split('.').pop() ?? ''
  return (
    extension === 'zip' || extension === 'geojson' || extension === 'json' || extension === 'wkt'
  )
}

const WKT_NAME_PATTERN =
  /^\s*(?:PROJCS|GEOGCS|PROJCRS|GEOGCRS|COMPD_CS|COMPOUNDCRS|BOUNDCRS)\s*\[\s*"([^"]+)"/i
const WKT_AUTHORITY_PATTERN =
  /(?:AUTHORITY\s*\[\s*"EPSG"\s*,\s*"(\d+)"\s*\]|ID\s*\[\s*"EPSG"\s*,\s*(\d+)\s*\])\s*\]\s*$/i

const extractWktName = (definition: string): string | null => {
  const match = definition.match(WKT_NAME_PATTERN)
  return match?.[1]?.trim() || null
}

const extractWktEpsgCode = (definition: string): string | null => {
  const match = definition.match(WKT_AUTHORITY_PATTERN)
  return match?.[1] ?? match?.[2] ?? null
}

const isWgs84Projection = (projection: unknown): boolean => {
  const record = projection as { projName?: unknown; datumCode?: unknown }
  return (
    record.projName === 'longlat' &&
    typeof record.datumCode === 'string' &&
    record.datumCode.toLowerCase() === 'wgs84'
  )
}

const toProcessingError = (message: string): ProcessingError =>
  new ProcessingError(ERR_SHAPEFILE, message)

/** Разбирает ручной ввод: EPSG:код, числовой EPSG, proj-строку или WKT. */
export const normalizeCrsInput = (rawValue: string): NormalizedCrs => {
  const raw = rawValue.trim()
  if (!raw) {
    throw toProcessingError('Не указана система координат')
  }

  let definition = raw
  const epsgMatch = /^EPSG\s*[:\s]\s*(\d+)$/i.exec(raw)
  if (epsgMatch) {
    definition = `EPSG:${epsgMatch[1]}`
  } else if (/^\d{4,6}$/.test(raw)) {
    definition = `EPSG:${raw}`
  } else if (!raw.startsWith('+')) {
    const wktCode = extractWktEpsgCode(raw)
    if (wktCode && proj4.defs(`EPSG:${wktCode}`)) {
      definition = `EPSG:${wktCode}`
    }
  }

  if (definition.startsWith('EPSG:') && !proj4.defs(definition)) {
    throw toProcessingError(
      `Система координат ${definition} не поддерживается автоматически. Укажите proj-строку или WKT.`,
    )
  }

  let projection: unknown
  try {
    projection = new proj4.Proj(definition === raw ? definition : raw)
  } catch {
    try {
      projection = new proj4.Proj(definition)
    } catch {
      throw toProcessingError(
        `Не удалось разобрать систему координат «${raw}». Укажите EPSG:xxxx или proj-строку.`,
      )
    }
  }

  let label = 'proj4'
  if (raw.trim().toUpperCase().startsWith('EPSG') || /^\d{4,6}$/.test(raw)) {
    label = definition
  } else if (!raw.startsWith('+')) {
    label = extractWktName(raw) ?? definition
  }

  return {
    definition,
    label,
    isWgs84: isWgs84Projection(projection),
  }
}

const createTransform = (definition: string): CrsTransform => {
  const converter = proj4(definition, 'EPSG:4326')
  return ([x, y]) => {
    const [longitude, latitude] = converter.forward([x, y])
    return [Number(longitude), Number(latitude)]
  }
}

const manualPlan = (manual: NormalizedCrs, validateResult = false): CrsPlan => ({
  report: { status: 'manual', label: manual.label },
  transform: manual.isWgs84 ? null : createTransform(manual.definition),
  allowOutsideWgs84: !manual.isWgs84,
  validateResult,
})

export const resolveManualCrsSelection = (selection?: CrsSelection): NormalizedCrs | null =>
  selection?.kind === 'manual' ? normalizeCrsInput(selection.value) : null

export const planNonShapefileCrs = (selection?: CrsSelection): CrsPlan => {
  const manual = resolveManualCrsSelection(selection)
  if (!manual) {
    return {
      report: { status: 'wgs84', label: 'WGS 84' },
      transform: null,
      allowOutsideWgs84: false,
      validateResult: false,
    }
  }
  return manualPlan(manual)
}

type PrjResolution =
  | { status: 'none' }
  | { status: 'invalid' }
  | { status: 'ambiguous' }
  | { status: 'resolved'; crs: NormalizedCrs }

const resolvePrjCrs = (prjTexts: readonly string[]): PrjResolution => {
  const cleaned = prjTexts
    .map((text) => text.replace(/^\uFEFF/, '').trim())
    .filter((text) => text !== '')
  if (cleaned.length === 0) return { status: 'none' }

  const resolved: NormalizedCrs[] = []
  for (const text of cleaned) {
    try {
      resolved.push(normalizeCrsInput(text))
    } catch {
      return { status: 'invalid' }
    }
  }

  const distinctDefinitions = new Set(
    resolved.map((crs) => crs.definition.replace(/\s+/g, ' ').trim().toUpperCase()),
  )
  if (distinctDefinitions.size > 1) return { status: 'ambiguous' }
  const first = resolved[0]
  if (!first) return { status: 'none' }
  return { status: 'resolved', crs: first }
}

export const planShapefileCrs = ({
  selection,
  prjTexts,
  coordinatesLookLikeWgs84,
}: {
  selection?: CrsSelection
  prjTexts: readonly string[]
  coordinatesLookLikeWgs84: boolean
}): CrsPlan => {
  const manual = resolveManualCrsSelection(selection)
  if (manual) return manualPlan(manual, true)

  const prj = resolvePrjCrs(prjTexts)
  if (prj.status === 'resolved') {
    const { crs } = prj
    return {
      report: {
        status: 'detected',
        label: crs.isWgs84 ? 'WGS 84' : crs.label,
        definition: crs.isWgs84 ? 'EPSG:4326' : crs.definition,
      },
      transform: crs.isWgs84 ? null : createTransform(crs.definition),
      allowOutsideWgs84: !crs.isWgs84,
      validateResult: false,
    }
  }

  if (coordinatesLookLikeWgs84 && prj.status !== 'ambiguous') {
    return {
      report: {
        status: 'assumed',
        label: 'WGS 84',
        warning: prj.status === 'invalid' ? 'UNRECOGNIZED_PRJ' : 'MISSING_PRJ',
      },
      transform: null,
      allowOutsideWgs84: false,
      validateResult: false,
    }
  }

  if (prj.status === 'ambiguous') {
    throw toProcessingError(
      'В архиве несколько shapefile с разными системами координат. ' +
        'Выберите CRS вручную или загрузите файлы по одному.',
    )
  }
  if (prj.status === 'invalid') {
    throw toProcessingError(
      'Не удалось распознать систему координат из .prj. Выберите CRS вручную.',
    )
  }
  throw toProcessingError(
    'Не удалось определить систему координат: в shapefile нет файла .prj. Выберите CRS вручную.',
  )
}

const isValidWgs84Coordinate = (longitude: number, latitude: number): boolean =>
  Number.isFinite(longitude) &&
  Number.isFinite(latitude) &&
  longitude >= -180 &&
  longitude <= 180 &&
  latitude >= -90 &&
  latitude <= 90

/** Все координаты результата выглядят как долгота/широта WGS84. */
export const resultLooksLikeWgs84 = (result: ProcessResult): boolean => {
  for (const coords of Object.values(result.paths)) {
    for (const coord of coords) {
      if (!isValidWgs84Coordinate(Number(coord[0]), Number(coord[1]))) return false
    }
  }
  for (const point of Object.values(result.points)) {
    if (!isValidWgs84Coordinate(Number(point.coords[0]), Number(point.coords[1]))) return false
  }
  return true
}

const validateResultWgs84 = (result: ProcessResult): void => {
  if (!resultLooksLikeWgs84(result)) {
    throw toProcessingError(
      'Координаты выходят за пределы WGS 84. Проверьте выбранную систему координат.',
    )
  }
}

const transformProcessResult = (result: ProcessResult, transform: CrsTransform): ProcessResult => {
  const transformCoord = (coord: number[]): number[] => {
    const [longitude, latitude] = transform([Number(coord[0]), Number(coord[1])])
    if (!isValidWgs84Coordinate(longitude, latitude)) {
      throw toProcessingError(
        'После перепроецирования координаты вышли за пределы WGS 84. Проверьте систему координат.',
      )
    }
    return coord.length > 2 ? [longitude, latitude, ...coord.slice(2)] : [longitude, latitude]
  }

  const paths: Record<string, number[][]> = {}
  for (const [id, coords] of Object.entries(result.paths)) {
    paths[id] = coords.map(transformCoord)
  }

  const points: Record<string, NmapPoint> = {}
  for (const [id, point] of Object.entries(result.points)) {
    const [longitude, latitude] = transform([Number(point.coords[0]), Number(point.coords[1])])
    if (!isValidWgs84Coordinate(longitude, latitude)) {
      throw toProcessingError(
        'После перепроецирования координаты вышли за пределы WGS 84. Проверьте систему координат.',
      )
    }
    points[id] = { ...point, coords: [longitude, latitude] }
  }

  return { ...result, paths, points }
}

export const applyCrsToResult = (result: ProcessResult, plan: CrsPlan): ProcessResult => {
  let next = result
  if (plan.transform) {
    next = transformProcessResult(result, plan.transform)
  } else if (plan.validateResult) {
    validateResultWgs84(result)
  }
  return { ...next, crs: plan.report }
}

export const withCrsReport = (result: ProcessResult, report: CrsReport): ProcessResult => ({
  ...result,
  crs: report,
})
