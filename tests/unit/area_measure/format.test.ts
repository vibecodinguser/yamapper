import { describe, expect, it } from 'vitest'
import {
  formatPerimeterValue,
  PERIMETER_DISPLAY_UNIT_KEY,
  resolvePerimeterDisplayUnit,
} from '@/lib/area_measure/format'

describe('area_measure: форматирование периметра', () => {
  it('выбирает метры до километра и километры начиная с километра', () => {
    expect(resolvePerimeterDisplayUnit(999)).toBe('m')
    expect(resolvePerimeterDisplayUnit(1_000)).toBe('km')
  })

  it('форматирует метры и километры с локализованной единицей', () => {
    const meters = formatPerimeterValue(450, 'ru')
    expect(meters.unit).toBe('m')
    expect(meters.unitKey).toBe(PERIMETER_DISPLAY_UNIT_KEY.m)
    expect(meters.value).toBe('450')

    const kilometers = formatPerimeterValue(1_500, 'en')
    expect(kilometers.unit).toBe('km')
    expect(kilometers.unitKey).toBe(PERIMETER_DISPLAY_UNIT_KEY.km)
    expect(kilometers.value).toBe('1.5')
  })
})
