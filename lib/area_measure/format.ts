import type { Locale } from '@/lib/i18n'
import type { MessageKey } from '@/lib/i18n/messages/types'

export type AreaDisplayUnit = 'sqm' | 'ha' | 'sqkm'

const SQUARE_METERS_PER_HECTARE = 10_000
const SQUARE_METERS_PER_SQUARE_KILOMETER = 1_000_000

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
  let value: string
  try {
    value = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'ru-RU', {
      maximumFractionDigits,
    }).format(scaled)
  } catch {
    value = scaled.toFixed(maximumFractionDigits).replace(/\.?0+$/, '')
  }
  return { unit, value, unitKey: AREA_DISPLAY_UNIT_KEY[unit] }
}
