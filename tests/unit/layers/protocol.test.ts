import { describe, expect, it } from 'vitest'
import type { LayerGeometry, LocalLayer } from '@/lib/layers/model'
import {
  isLayersDispose,
  isLayersRequest,
  isLayersTileStatusRequestMessage,
  LAYERS_DISPOSE_TYPE,
  LAYERS_MESSAGE_TYPE,
  LAYERS_REQUEST_TYPE,
  LAYERS_TILE_DATA_TYPE,
  LAYERS_TILE_FETCH_TYPE,
  LAYERS_TILE_STATUS_ACTION,
  LAYERS_TILE_STATUS_MESSAGE,
  LAYERS_TILE_STATUS_REQUEST_ACTION,
  parseLayersSnapshot,
  parseLayersTileData,
  parseLayersTileFetch,
  parseLayersTileStatus,
  parseLayersTileStatusAction,
} from '@/lib/layers/protocol'

const geometry: LayerGeometry = {
  points: [{ id: 'p1', coords: [37.5, 55.7] }],
  paths: [],
}

const localLayer: LocalLayer = {
  id: 'local-1',
  kind: 'local',
  name: 'Файл',
  visible: true,
  opacity: 1,
  style: { color: '#1e88e5', strokeWidth: 2, fillOpacity: 0.2 },
  sourceFileName: 'file.geojson',
  featureCount: 1,
  createdAt: 1,
}

describe('parseLayersSnapshot', () => {
  it('разбирает валидный снимок и сохраняет геометрию', () => {
    const parsed = parseLayersSnapshot({
      type: LAYERS_MESSAGE_TYPE,
      snapshot: {
        revision: 2,
        layers: [
          { layer: localLayer, geometry },
          {
            layer: {
              id: 'tile-1',
              kind: 'xyz',
              name: 'Схема',
              url: 'https://tiles.example.com/{z}/{x}/{y}.png',
            },
          },
        ],
      },
    })

    expect(parsed).toEqual({
      revision: 2,
      layers: [
        { layer: localLayer, geometry },
        {
          layer: {
            id: 'tile-1',
            kind: 'xyz',
            name: 'Схема',
            url: 'https://tiles.example.com/{z}/{x}/{y}.png',
          },
          geometry: undefined,
        },
      ],
    })
  })

  it('отбрасывает битые слои и геометрию, не падая', () => {
    const parsed = parseLayersSnapshot({
      type: LAYERS_MESSAGE_TYPE,
      snapshot: {
        revision: 'abc',
        layers: [
          null,
          { layer: { id: '', kind: 'local' } },
          { layer: { id: 'bad', kind: 'wms', url: 42 } },
          { layer: localLayer, geometry: { points: 'нет' } },
          { layer: localLayer },
        ],
      },
    })

    expect(parsed?.revision).toBe(0)
    expect(parsed?.layers).toEqual([{ layer: localLayer, geometry: undefined }])
  })

  it('возвращает null на чужой тип и отсутствующий снимок', () => {
    expect(parseLayersSnapshot(null)).toBeNull()
    expect(parseLayersSnapshot({ type: 'другое' })).toBeNull()
    expect(parseLayersSnapshot({ type: LAYERS_MESSAGE_TYPE })).toBeNull()
    expect(
      parseLayersSnapshot({ type: LAYERS_MESSAGE_TYPE, snapshot: { layers: 'нет' } }),
    ).toBeNull()
  })
})

describe('сообщения протокола', () => {
  it('распознаёт запрос, выгрузку и запрос статусов', () => {
    expect(isLayersRequest({ type: LAYERS_REQUEST_TYPE })).toBe(true)
    expect(isLayersRequest({ type: 'другое' })).toBe(false)
    expect(isLayersDispose({ type: LAYERS_DISPOSE_TYPE })).toBe(true)
    expect(isLayersDispose(null)).toBe(false)
    expect(isLayersTileStatusRequestMessage({ action: LAYERS_TILE_STATUS_REQUEST_ACTION })).toBe(
      true,
    )
    expect(isLayersTileStatusRequestMessage({ action: 'другое' })).toBe(false)
  })

  it('разбирает статус тайлов из MAIN-мира', () => {
    expect(
      parseLayersTileStatus({
        type: LAYERS_TILE_STATUS_MESSAGE,
        layerId: 'tile-1',
        status: 'ok',
      }),
    ).toEqual({ layerId: 'tile-1', status: 'ok' })
    expect(
      parseLayersTileStatus({
        type: LAYERS_TILE_STATUS_MESSAGE,
        layerId: 'tile-1',
        status: 'unknown',
      }),
    ).toBeNull()
    expect(parseLayersTileStatus({ type: LAYERS_TILE_STATUS_MESSAGE, layerId: '' })).toBeNull()
  })

  it('разбирает статус тайлов для попапа', () => {
    expect(
      parseLayersTileStatusAction({
        action: LAYERS_TILE_STATUS_ACTION,
        layerId: 'tile-1',
        status: 'error',
      }),
    ).toEqual({ layerId: 'tile-1', status: 'error' })
    expect(
      parseLayersTileStatusAction({
        action: LAYERS_TILE_STATUS_ACTION,
        layerId: 'tile-1',
        status: 'ok',
      }),
    ).toEqual({ layerId: 'tile-1', status: 'ok' })
    expect(parseLayersTileStatusAction({ action: LAYERS_TILE_STATUS_ACTION })).toBeNull()
  })
})

describe('загрузка тайлов через протокол', () => {
  it('разбирает запрос тайла', () => {
    expect(
      parseLayersTileFetch({
        type: LAYERS_TILE_FETCH_TYPE,
        requestId: 'req-1',
        url: 'https://tiles.example.com/1/0/0.png',
      }),
    ).toEqual({ requestId: 'req-1', url: 'https://tiles.example.com/1/0/0.png' })
    expect(
      parseLayersTileFetch({ type: LAYERS_TILE_FETCH_TYPE, requestId: '', url: 'x' }),
    ).toBeNull()
    expect(parseLayersTileFetch({ type: 'другое', requestId: 'req', url: 'x' })).toBeNull()
  })

  it('разбирает ответ с data URL и без него', () => {
    expect(
      parseLayersTileData({
        type: LAYERS_TILE_DATA_TYPE,
        requestId: 'req-1',
        ok: true,
        dataUrl: 'data:image/png;base64,AA==',
      }),
    ).toEqual({ requestId: 'req-1', ok: true, dataUrl: 'data:image/png;base64,AA==' })
    expect(
      parseLayersTileData({ type: LAYERS_TILE_DATA_TYPE, requestId: 'req-1', ok: false }),
    ).toEqual({ requestId: 'req-1', ok: false })
    expect(parseLayersTileData({ type: LAYERS_TILE_DATA_TYPE, requestId: '', ok: true })).toBeNull()
  })
})
