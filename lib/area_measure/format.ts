import type { Locale } from '@/lib/i18n'
import type { MessageKey } from '@/lib/i18n/messages/types'

export type AreaDisplayUnit = 'sqm' | 'ha' | 'sqkm'
export type PerimeterDisplayUnit = 'm' | 'km'

const SQUARE_METERS_PER_HECTARE = 10_000
const SQUARE_METERS_PER_SQUARE_KILOMETER = 1_000_000
const METERS_PER_KILOMETER = 1_000

export const resolveAreaDisplayUnit = (areaM2: number): AreaDisplayUnit => {
  if (areaM2 >= SQUARE_METERS_PER_SQUARE_KILOMETER) return 'sqkm'
  if (areaM2 >= SQUARE_METERS_PER_HECTARE) return 'ha'
  return 'sqm'
}

export const AREA_DISPLAY_UNIT_KEY: Record<AreaDisplayUnit, MessageKey> = {
  sqm: 'areaMeasure.unitSqm',
  ha: 'areaMeasure.unitHa',
  sqkm: 'areaMeasure.unitSqkm',
}

export const resolvePerimeterDisplayUnit = (perimeterM: number): PerimeterDisplayUnit =>
  perimeterM >= METERS_PER_KILOMETER ? 'km' : 'm'

export const PERIMETER_DISPLAY_UNIT_KEY: Record<PerimeterDisplayUnit, MessageKey> = {
  m: 'areaMeasure.unitMeter',
  km: 'areaMeasure.unitKilometer',
}

const formatNumber = (value: number, locale: Locale, maximumFractionDigits: number): string => {
  try {
    return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'ru-RU', {
      maximumFractionDigits,
    }).format(value)
  } catch {
    return value.toFixed(maximumFractionDigits).replace(/\.?0+$/, '')
  }
}

/** Делит площадь на удобную единицу и число с локализованным форматом. */
export const formatAreaValue = (
  areaM2: number,
  locale: Locale,
): { unit: AreaDisplayUnit; value: string; unitKey: MessageKey } => {
  const unit = resolveAreaDisplayUnit(areaM2)
  const divisor =
    unit === 'sqkm'
      ? SQUARE_METERS_PER_SQUARE_KILOMETER
      : unit === 'ha'
        ? SQUARE_METERS_PER_HECTARE
        : 1
  const scaled = areaM2 / divisor
  const maximumFractionDigits = unit === 'sqkm' ? 3 : unit === 'ha' ? 2 : scaled >= 100 ? 0 : 1
  return {
    unit,
    value: formatNumber(scaled, locale, maximumFractionDigits),
    unitKey: AREA_DISPLAY_UNIT_KEY[unit],
  }
}

/** Делит периметр на удобную единицу и число с локализованным форматом. */
export const formatPerimeterValue = (
  perimeterM: number,
  locale: Locale,
): { unit: PerimeterDisplayUnit; value: string; unitKey: MessageKey } => {
  const unit = resolvePerimeterDisplayUnit(perimeterM)
  const scaled = unit === 'km' ? perimeterM / METERS_PER_KILOMETER : perimeterM
  const maximumFractionDigits = unit === 'km' ? 3 : scaled >= 100 ? 0 : 1
  return {
    unit,
    value: formatNumber(scaled, locale, maximumFractionDigits),
    unitKey: PERIMETER_DISPLAY_UNIT_KEY[unit],
  }
}
