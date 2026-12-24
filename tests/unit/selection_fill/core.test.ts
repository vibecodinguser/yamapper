import { describe, expect, it } from 'vitest'
import {
  createDefaultSelectionFillSettings,
  DEFAULT_SELECTION_FILL_COLOR,
  normalizeSelectionFillColor,
  normalizeSelectionFillSettings,
  resolveSelectionFillCategory,
  SELECTION_FILL_CATEGORIES,
  selectionFillRgba,
  toSelectionFillColorInputValue,
} from '@/lib/selection_fill'

describe('selection fill settings core', () => {
  it('даёт выключенную заливку с одним цветом по умолчанию', () => {
    const settings = createDefaultSelectionFillSettings()

    expect(settings.enabled).toBe(false)
    expect(settings.color).toBe(DEFAULT_SELECTION_FILL_COLOR)
    expect(settings.color).toBe('#2e9d4f')
  })

  it('нормализует hex-цвета и пустой ввод отдельно от значения по умолчанию', () => {
    expect(normalizeSelectionFillColor(' zz ')).toBeNull()
    expect(normalizeSelectionFillColor('#AbC')).toBe('#aabbcc')
    expect(normalizeSelectionFillColor('2E9D4F')).toBe('#2e9d4f')
    expect(toSelectionFillColorInputValue('#2e9d4f')).toBe('2e9d4f')
    expect(toSelectionFillColorInputValue(null)).toBe('')
  })

  it('восстанавливает недостающие или повреждённые настройки', () => {
    const settings = normalizeSelectionFillSettings({
      enabled: false,
      color: '#123',
    })

    expect(settings).toEqual({ enabled: false, color: '#112233' })
    expect(normalizeSelectionFillSettings({ color: 'zz' })).toEqual(
      createDefaultSelectionFillSettings(),
    )
    expect(normalizeSelectionFillSettings(undefined)).toEqual(createDefaultSelectionFillSettings())
  })

  it('переносит старые сохранения с четырьмя цветами на один цвет', () => {
    const settings = normalizeSelectionFillSettings({
      enabled: true,
      colors: {
        vegetation: 'zz',
        relief: '#123',
        hydro: '#2f7fd1',
        admin: '#a45bd1',
      },
    })

    expect(settings).toEqual({ enabled: true, color: '#112233' })
  })

  it('определяет категории по префиксу и не путает адреса с АТД', () => {
    expect(resolveSelectionFillCategory('vegetation_el')?.id).toBe('vegetation')
    expect(resolveSelectionFillCategory('relief_fc')?.id).toBe('relief')
    expect(resolveSelectionFillCategory('hydro_fc_el')?.id).toBe('hydro')
    expect(resolveSelectionFillCategory('ad_fc')?.id).toBe('admin')
    expect(resolveSelectionFillCategory('ad_neutral_el')?.id).toBe('admin')
    expect(resolveSelectionFillCategory('addr_unity')).toBeNull()
    expect(resolveSelectionFillCategory('rd_el')).toBeNull()
    expect(resolveSelectionFillCategory(null)).toBeNull()
  })

  it('все категории имеют уникальный id', () => {
    expect(SELECTION_FILL_CATEGORIES.map((category) => category.id)).toEqual([
      'vegetation',
      'relief',
      'hydro',
      'admin',
    ])
    expect(new Set(SELECTION_FILL_CATEGORIES.map((category) => category.id)).size).toBe(4)
  })

  it('переводит цвет в полупрозрачный rgba', () => {
    expect(selectionFillRgba('#2e9d4f')).toBe('rgba(46, 157, 79, 0.25)')
    expect(selectionFillRgba('zz')).toBe('rgba(0, 0, 0, 0.25)')
  })
})
