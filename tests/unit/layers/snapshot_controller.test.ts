import { describe, expect, it, vi } from 'vitest'
import { LayersContentController } from '@/lib/layers/controller'
import type { LayerGeometry, LayersState } from '@/lib/layers/model'
import { buildLayersSnapshot, collectLocalGeometryIds } from '@/lib/layers/snapshot'

const geometry: LayerGeometry = {
  points: [{ id: 'p1', coords: [37.5, 55.7] }],
  paths: [],
}

const localLayer = {
  id: 'local-1',
  kind: 'local' as const,
  name: 'Файл',
  visible: true,
  opacity: 1,
  style: { color: '#1e88e5', strokeWidth: 2, fillOpacity: 0.2 },
  sourceFileName: 'file.geojson',
  featureCount: 1,
  createdAt: 1,
}

const tileLayer = {
  id: 'tile-1',
  kind: 'xyz' as const,
  name: 'Схема',
  visible: true,
  opacity: 1,
  url: 'https://tiles.example.com/{z}/{x}/{y}.png',
  createdAt: 2,
}

describe('snapshot', () => {
  it('не включает локальный слой без геометрии', () => {
    const state: LayersState = { layers: [localLayer, tileLayer], presets: [] }
    const snapshot = buildLayersSnapshot(state, new Map(), 5)
    expect(snapshot.revision).toBe(5)
    expect(snapshot.layers).toEqual([{ layer: tileLayer }])
  })

  it('включает локальный слой с геометрией', () => {
    const state: LayersState = { layers: [localLayer], presets: [] }
    const snapshot = buildLayersSnapshot(state, new Map([['local-1', geometry]]), 1)
    expect(snapshot.layers).toEqual([{ layer: localLayer, geometry }])
  })

  it('собирает id локальных слоёв', () => {
    expect(collectLocalGeometryIds({ layers: [localLayer, tileLayer], presets: [] })).toEqual([
      'local-1',
    ])
  })
})

describe('LayersContentController', () => {
  const createController = (stateRef: { current: LayersState }) => {
    const getGeometry = vi.fn(async (layerId: string) => (layerId === 'local-1' ? geometry : null))
    const postSnapshot = vi.fn()
    const postTileStatusToFrame = vi.fn()
    const frame = {} as Window
    const controller = new LayersContentController({
      getState: async () => stateRef.current,
      getGeometry,
      postSnapshot,
      getPopupFrameWindow: () => frame,
      postTileStatusToFrame,
    })
    return { controller, getGeometry, postSnapshot, postTileStatusToFrame, frame }
  }

  it('загружает геометрию и публикует снимок', async () => {
    const stateRef = { current: { layers: [localLayer, tileLayer], presets: [] } as LayersState }
    const { controller, getGeometry, postSnapshot } = createController(stateRef)

    await controller.refresh()

    expect(getGeometry).toHaveBeenCalledWith('local-1')
    expect(postSnapshot).toHaveBeenCalledWith({
      revision: 1,
      layers: [{ layer: localLayer, geometry }, { layer: tileLayer }],
    })
  })

  it('кэширует геометрию и перечитывает её после удаления слоя', async () => {
    const stateRef = { current: { layers: [localLayer], presets: [] } as LayersState }
    const { controller, getGeometry } = createController(stateRef)

    await controller.refresh()
    await controller.refresh()
    expect(getGeometry).toHaveBeenCalledTimes(1)

    stateRef.current = { layers: [], presets: [] }
    await controller.refresh()
    stateRef.current = { layers: [localLayer], presets: [] }
    await controller.refresh()
    expect(getGeometry).toHaveBeenCalledTimes(2)
  })

  it('пересылает статусы тайлов попапу и по запросу', async () => {
    const stateRef = { current: { layers: [tileLayer], presets: [] } as LayersState }
    const { controller, postTileStatusToFrame, frame } = createController(stateRef)

    controller.handleTileStatus({ layerId: 'tile-1', status: 'error' })
    expect(postTileStatusToFrame).toHaveBeenCalledWith(frame, {
      layerId: 'tile-1',
      status: 'error',
    })

    postTileStatusToFrame.mockClear()
    controller.handleTileStatusRequest()
    expect(postTileStatusToFrame).toHaveBeenCalledWith(frame, {
      layerId: 'tile-1',
      status: 'error',
    })
  })

  it('проверяет URL тайла по текущим слоям', async () => {
    const stateRef = { current: { layers: [tileLayer], presets: [] } as LayersState }
    const { controller } = createController(stateRef)

    expect(controller.isTileUrlAllowed('https://tiles.example.com/1/0/0.png')).toBe(false)
    await controller.refresh()
    expect(controller.isTileUrlAllowed('https://tiles.example.com/1/0/0.png')).toBe(true)
    expect(controller.isTileUrlAllowed('https://evil.example.com/1/0/0.png')).toBe(false)
  })

  it('не публикует снимок после dispose', async () => {
    const stateRef = { current: { layers: [tileLayer], presets: [] } as LayersState }
    const { controller, postSnapshot } = createController(stateRef)
    controller.dispose()
    await controller.refresh()
    controller.publishCurrent()
    expect(postSnapshot).not.toHaveBeenCalled()
  })
})
