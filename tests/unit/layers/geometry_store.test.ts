import { beforeEach, describe, expect, it } from 'vitest'
import {
  deleteLayerGeometry,
  estimateGeometryBytes,
  getStoredLocalLayerIds,
  getTotalLayerGeometryBytes,
  listLayerGeometryInfo,
  loadLayerGeometry,
  resetLayerGeometryMemoryForTests,
  saveLayerGeometry,
} from '@/lib/layers/geometry_store'
import type { LayerGeometry } from '@/lib/layers/model'

const geometry: LayerGeometry = {
  points: [{ id: 'p1', coords: [37.5, 55.7], name: 'Точка' }],
  paths: [
    {
      id: 'l1',
      coords: [
        [37.5, 55.7],
        [37.6, 55.8],
      ],
      closed: false,
    },
  ],
}

describe('geometry_store', () => {
  beforeEach(() => {
    resetLayerGeometryMemoryForTests()
  })

  it('сохраняет и читает геометрию', async () => {
    const size = await saveLayerGeometry('layer-1', geometry)

    expect(size).toBe(estimateGeometryBytes(geometry))
    expect(await loadLayerGeometry('layer-1')).toEqual(geometry)
    expect(await loadLayerGeometry('нет')).toBeNull()
  })

  it('перечисляет размеры и считает общий объём', async () => {
    await saveLayerGeometry('layer-1', geometry)
    await saveLayerGeometry('layer-2', { points: [], paths: [] })

    expect(await listLayerGeometryInfo()).toEqual([
      { id: 'layer-1', byteSize: estimateGeometryBytes(geometry) },
      { id: 'layer-2', byteSize: 0 },
    ])
    expect(await getStoredLocalLayerIds()).toEqual(new Set(['layer-1', 'layer-2']))
    expect(await getTotalLayerGeometryBytes()).toBe(estimateGeometryBytes(geometry))
  })

  it('удаляет геометрию', async () => {
    await saveLayerGeometry('layer-1', geometry)
    await deleteLayerGeometry('layer-1')

    expect(await loadLayerGeometry('layer-1')).toBeNull()
    expect(await getStoredLocalLayerIds()).toEqual(new Set())
  })
})
