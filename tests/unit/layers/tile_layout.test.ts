import { describe, expect, it } from 'vitest'
import { computeTileLayout } from '@/lib/layers/render/tile_layout'

describe('computeTileLayout', () => {
  it('возвращает четыре тайла для центра мира на зуме 1', () => {
    const layout = computeTileLayout({
      center: [0, 0],
      zoom: 1,
      width: 512,
      height: 512,
    })

    expect(layout.tileZoom).toBe(1)
    expect(layout.scale).toBe(1)
    expect(layout.tiles).toHaveLength(4)
    expect(layout.tiles[0]).toEqual({ z: 1, x: 0, y: 0, left: 0, top: 0, size: 256 })
    expect(layout.tiles[3]).toEqual({ z: 1, x: 1, y: 1, left: 256, top: 256, size: 256 })
  })

  it('масштабирует тайлы на дробном зуме', () => {
    const layout = computeTileLayout({
      center: [0, 0],
      zoom: 1.5,
      width: 512,
      height: 512,
    })

    expect(layout.tileZoom).toBe(1)
    expect(layout.scale).toBeCloseTo(Math.SQRT2, 6)
    expect(layout.tiles).toHaveLength(4)
    expect(layout.tiles[0]?.size).toBeCloseTo(256 * Math.SQRT2, 6)
  })

  it('возвращает пустую сетку вне диапазона и при некорректных данных', () => {
    const base = { center: [0, 0] as [number, number], width: 512, height: 512 }
    expect(computeTileLayout({ ...base, zoom: 2, minZoom: 3 }).tiles).toEqual([])
    expect(computeTileLayout({ ...base, zoom: 2, maxZoom: 1 }).tiles).toEqual([])
    expect(computeTileLayout({ ...base, zoom: 2, width: 0 }).tiles).toEqual([])
    expect(computeTileLayout({ ...base, zoom: Number.NaN }).tiles).toEqual([])
    expect(computeTileLayout({ ...base, center: [Number.NaN, 0], zoom: 2 }).tiles).toEqual([])
  })

  it('не выходит за границы тайловой сетки', () => {
    const layout = computeTileLayout({
      center: [-180, 85],
      zoom: 0,
      width: 512,
      height: 512,
    })
    expect(layout.tiles.every((tile) => tile.x >= 0 && tile.y >= 0)).toBe(true)
    expect(layout.tiles.length).toBeGreaterThan(0)
  })
})
