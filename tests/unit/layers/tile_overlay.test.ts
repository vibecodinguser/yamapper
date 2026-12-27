// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TileLayer } from '@/lib/layers/model'
import { LayersTileOverlay } from '@/lib/layers/render/tile_overlay'

const xyzLayer = (overrides: Partial<TileLayer> = {}): TileLayer => ({
  id: 'tile-1',
  kind: 'xyz',
  name: 'Схема',
  visible: true,
  opacity: 1,
  url: 'https://tiles.example.com/{z}/{x}/{y}.png',
  createdAt: 1,
  ...overrides,
})

const createMap = () => {
  const element = document.createElement('div')
  document.body.appendChild(element)
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    x: 10,
    y: 20,
    left: 10,
    top: 20,
    right: 522,
    bottom: 532,
    width: 512,
    height: 512,
    toJSON: () => ({}),
  })
  return {
    element,
    getCenter: () => [0, 0] as [number, number],
    getZoom: () => 1,
    container: { getElement: () => element },
  }
}

describe('LayersTileOverlay', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('создаёт контейнер по прямоугольнику карты и загружает видимые тайлы', () => {
    const map = createMap()
    const onStatus = vi.fn()
    const overlay = new LayersTileOverlay(onStatus)
    overlay.setMap(map)
    overlay.setLayers([{ layer: xyzLayer(), zIndex: 5 }])
    overlay.refresh()

    const container = document.querySelector<HTMLElement>('.nmap-layers-tile-layer')
    expect(container).not.toBeNull()
    expect(container?.style.left).toBe('10px')
    expect(container?.style.top).toBe('20px')
    expect(container?.style.width).toBe('512px')
    expect(container?.style.height).toBe('512px')
    expect(container?.style.zIndex).toBe('5')
    expect(container?.dataset.nmapLayerId).toBe('tile-1')

    const images = container?.querySelectorAll<HTMLImageElement>('.nmap-layers-tile')
    expect(images).toHaveLength(4)
    expect(images?.[0]?.src).toBe('https://tiles.example.com/1/0/0.png')

    images?.[0]?.dispatchEvent(new Event('load'))
    expect(onStatus).toHaveBeenCalledWith('tile-1', 'ok')

    images?.[1]?.dispatchEvent(new Event('error'))
    expect(onStatus).toHaveBeenCalledWith('tile-1', 'error')

    overlay.destroy()
    expect(document.querySelector('.nmap-layers-tile-layer')).toBeNull()
  })

  it('прячет и очищает выключенный слой', () => {
    const map = createMap()
    const overlay = new LayersTileOverlay()
    overlay.setMap(map)
    overlay.setLayers([{ layer: xyzLayer(), zIndex: 1 }])
    overlay.refresh()
    expect(document.querySelectorAll('.nmap-layers-tile')).toHaveLength(4)

    overlay.setLayers([{ layer: xyzLayer({ visible: false }), zIndex: 1 }])
    overlay.refresh()
    const container = document.querySelector<HTMLElement>('.nmap-layers-tile-layer')
    expect(container?.style.display).toBe('none')
    expect(document.querySelectorAll('.nmap-layers-tile')).toHaveLength(0)
    overlay.destroy()
  })

  it('сообщает об ошибке для небезопасного URL и не создаёт картинок', () => {
    const map = createMap()
    const onStatus = vi.fn()
    const overlay = new LayersTileOverlay(onStatus)
    overlay.setMap(map)
    overlay.setLayers([
      {
        layer: xyzLayer({ url: 'http://tiles.example.com/{z}/{x}/{y}.png' }),
        zIndex: 1,
      },
    ])
    overlay.refresh()

    expect(document.querySelectorAll('.nmap-layers-tile')).toHaveLength(0)
    expect(onStatus).toHaveBeenCalledWith('tile-1', 'error')
    overlay.destroy()
  })

  it('удаляет контейнеры слоёв, которых больше нет в списке', () => {
    const map = createMap()
    const overlay = new LayersTileOverlay()
    overlay.setMap(map)
    overlay.setLayers([{ layer: xyzLayer(), zIndex: 1 }])
    overlay.refresh()
    overlay.setLayers([])
    overlay.refresh()
    expect(document.querySelector('.nmap-layers-tile-layer')).toBeNull()
    overlay.destroy()
  })

  it('обновляет прозрачность и порядок без пересоздания контейнера', () => {
    const map = createMap()
    const overlay = new LayersTileOverlay()
    overlay.setMap(map)
    overlay.setLayers([{ layer: xyzLayer(), zIndex: 1 }])
    overlay.refresh()
    const first = document.querySelector('.nmap-layers-tile-layer')

    overlay.setLayers([{ layer: xyzLayer({ opacity: 0.4 }), zIndex: 9 }])
    const next = document.querySelector<HTMLElement>('.nmap-layers-tile-layer')
    expect(next).toBe(first)
    expect(next?.style.opacity).toBe('0.4')
    expect(next?.style.zIndex).toBe('9')
    overlay.destroy()
  })

  it('пересчитывает WMS-URL с BBOX', () => {
    const map = createMap()
    const overlay = new LayersTileOverlay()
    overlay.setMap(map)
    overlay.setLayers([
      {
        layer: xyzLayer({
          kind: 'wms',
          url: 'https://wms.example.com/service',
          wmsLayers: 'ns:layer',
          wmsVersion: '1.3.0',
          wmsFormat: 'image/png',
          wmsCrs: 'EPSG:3857',
        }),
        zIndex: 1,
      },
    ])
    overlay.refresh()

    const image = document.querySelector<HTMLImageElement>('.nmap-layers-tile')
    const src = new URL(image?.src ?? '')
    expect(src.searchParams.get('REQUEST')).toBe('GetMap')
    expect(src.searchParams.get('LAYERS')).toBe('ns:layer')
    expect(src.searchParams.get('CRS')).toBe('EPSG:3857')
    expect(src.searchParams.get('BBOX')).not.toBeNull()
    overlay.destroy()
  })
})
