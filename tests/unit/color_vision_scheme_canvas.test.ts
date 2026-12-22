import { describe, expect, it } from 'vitest'
import { mapCanvasColor } from '@/lib/color_vision_scheme_canvas'

describe('mapCanvasColor', () => {
  it('не трогает цвета при выключенной схеме', () => {
    expect(mapCanvasColor('#ff1818', null)).toBe('#ff1818')
    expect(mapCanvasColor('rgba(255, 24, 24, 1)', null)).toBe('rgba(255, 24, 24, 1)')
  })

  it('перекрашивает семантические цвета для протанопии', () => {
    expect(mapCanvasColor('#ff1818', 'protanopia')).toBe('#d55e00')
    expect(mapCanvasColor('#3eeec7', 'protanopia')).toBe('#0072b2')
    expect(mapCanvasColor('#ffff00', 'protanopia')).toBe('#e69f00')
    expect(mapCanvasColor('#ff6c02', 'protanopia')).toBe('#f0e442')
  })

  it('перекрашивает семантические цвета для дейтеранопии', () => {
    expect(mapCanvasColor('#629f2d', 'deuteranopia')).toBe('#009e73')
    expect(mapCanvasColor('ff1818', 'deuteranopia')).toBe('#d55e00')
  })

  it('перекрашивает семантические цвета для тританопии', () => {
    expect(mapCanvasColor('#ff1818', 'tritanopia')).toBe('#d55e00')
    expect(mapCanvasColor('#629f2d', 'tritanopia')).toBe('#009e73')
    expect(mapCanvasColor('#ff6c02', 'tritanopia')).toBe('#cc79a7')
  })

  it('понимает rgb/rgba и сохраняет прозрачность', () => {
    expect(mapCanvasColor('rgba(255, 24, 24, 0.5)', 'protanopia')).toBe('rgba(213, 94, 0, 0.5)')
    expect(mapCanvasColor('rgb(255, 255, 0)', 'protanopia')).toBe('#e69f00')
  })

  it('оставляет неизвестные цвета и нестроковые значения как есть', () => {
    expect(mapCanvasColor('#123456', 'protanopia')).toBe('#123456')
    const gradient = { kind: 'gradient' }
    expect(mapCanvasColor(gradient, 'protanopia')).toBe(gradient)
  })
})
