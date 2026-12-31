/**
 * Договор между попапом слоёв, изолированным миром и MAIN-миром карты.
 *
 * MAIN-мир не видит расширенных API: снимок слоёв приходит событием
 * `window.postMessage`, а сообщения о состоянии тайлов идут обратно и
 * пересылаются попапу через iframe.
 */

import { NMAPS_ORIGIN } from '@/lib/extension_origins'
import type { Layer, LayerGeometry } from './model'

export const LAYERS_POPUP_ID = 'nmapLayersPopup'
export const LAYERS_FIT_HEIGHT_MESSAGE = 'LAYERS_FIT_HEIGHT' as const

export const LAYERS_MESSAGE_TYPE = 'nmap:layers-render' as const
export const LAYERS_REQUEST_TYPE = 'nmap:layers-request' as const
export const LAYERS_DISPOSE_TYPE = 'nmap:layers-dispose' as const
export const LAYERS_TILE_STATUS_MESSAGE = 'nmap:layers-tile-status' as const
export const LAYERS_TILE_FETCH_TYPE = 'nmap:layers-tile-fetch' as const
export const LAYERS_TILE_DATA_TYPE = 'nmap:layers-tile-data' as const

/** Действие фонового скрипта: отдать геометрию локального слоя. */
export const GET_LAYER_GEOMETRY_ACTION = 'layersGetGeometry' as const
/** Действия фонового скрипта: сохранить, удалить и перечислить геометрию. */
export const SAVE_LAYER_GEOMETRY_ACTION = 'layersSaveGeometry' as const
export const DELETE_LAYER_GEOMETRY_ACTION = 'layersDeleteGeometry' as const
export const LIST_LAYER_GEOMETRY_ACTION = 'layersListGeometry' as const
/** Действие фонового скрипта: скачать тайл и вернуть data URL. */
export const FETCH_LAYER_TILE_ACTION = 'layersFetchTile' as const
/** Действие фонового скрипта: найти кадастровый объект в НСПД. */
export const SEARCH_NSPD_CADASTRAL_ACTION = 'layersSearchNspdCadastral' as const

/** Найденный в НСПД объект: контур в WGS84 и данные для перехода к нему. */
export type NspdCadastralSearchResult = {
  cadNumber: string
  address?: string
  categoryName?: string
  geometry: LayerGeometry
  featureCount: number
  /** `[minLon, minLat, maxLon, maxLat]` в WGS84. */
  bbox: [number, number, number, number]
  /** `[lon, lat]` в WGS84. */
  center: [number, number]
}
/** Сообщение попапу о состоянии загрузки тайлов (через iframe). */
export const LAYERS_TILE_STATUS_ACTION = 'layersTileStatus' as const
/** Запрос попапа: пришли текущие статусы тайлов. */
export const LAYERS_TILE_STATUS_REQUEST_ACTION = 'layersTileStatusRequest' as const

type LayersRenderLayer = {
  layer: Layer
  geometry?: LayerGeometry
}

export type LayersRenderSnapshot = {
  revision: number
  layers: LayersRenderLayer[]
}

export type LayersTileStatus = {
  layerId: string
  status: 'ok' | 'error'
}

type LayersRenderMessage = {
  type: typeof LAYERS_MESSAGE_TYPE
  snapshot: LayersRenderSnapshot
}

type LayersRequestMessage = {
  type: typeof LAYERS_REQUEST_TYPE
}

type LayersDisposeMessage = {
  type: typeof LAYERS_DISPOSE_TYPE
}

type LayersTileStatusMessage = {
  type: typeof LAYERS_TILE_STATUS_MESSAGE
  layerId: string
  status: 'ok' | 'error'
}

type LayersTileStatusActionMessage = {
  action: typeof LAYERS_TILE_STATUS_ACTION
  layerId: string
  status: 'ok' | 'error'
}

type LayersTileStatusRequestMessage = {
  action: typeof LAYERS_TILE_STATUS_REQUEST_ACTION
}

type LayersTileFetchRequest = {
  requestId: string
  url: string
}

export type LayersTileDataResponse = {
  requestId: string
  ok: boolean
  dataUrl?: string
}

type LayersTileFetchMessage = {
  type: typeof LAYERS_TILE_FETCH_TYPE
  requestId: string
  url: string
}

type LayersTileDataMessage = {
  type: typeof LAYERS_TILE_DATA_TYPE
  requestId: string
  ok: boolean
  dataUrl?: string
}

export const postLayersSnapshot = (snapshot: LayersRenderSnapshot): void => {
  if (typeof window === 'undefined') return
  window.postMessage(
    { type: LAYERS_MESSAGE_TYPE, snapshot } satisfies LayersRenderMessage,
    NMAPS_ORIGIN,
  )
}

/** Просит изолированный мир прислать актуальный снимок слоёв. */
export const requestLayersFromPage = (): void => {
  if (typeof window === 'undefined') return
  window.postMessage({ type: LAYERS_REQUEST_TYPE } satisfies LayersRequestMessage, NMAPS_ORIGIN)
}

export const postLayersDispose = (): void => {
  if (typeof window === 'undefined') return
  window.postMessage({ type: LAYERS_DISPOSE_TYPE } satisfies LayersDisposeMessage, NMAPS_ORIGIN)
}

export const postLayersTileStatus = (status: LayersTileStatus): void => {
  if (typeof window === 'undefined') return
  window.postMessage(
    {
      type: LAYERS_TILE_STATUS_MESSAGE,
      layerId: status.layerId,
      status: status.status,
    } satisfies LayersTileStatusMessage,
    NMAPS_ORIGIN,
  )
}

export const postLayersTileStatusToFrame = (
  target: Window | null | undefined,
  status: LayersTileStatus,
): void => {
  if (!target) return
  target.postMessage(
    {
      action: LAYERS_TILE_STATUS_ACTION,
      layerId: status.layerId,
      status: status.status,
    } satisfies LayersTileStatusActionMessage,
    '*',
  )
}

export const postLayersTileFetch = (request: LayersTileFetchRequest): void => {
  if (typeof window === 'undefined') return
  window.postMessage(
    {
      type: LAYERS_TILE_FETCH_TYPE,
      requestId: request.requestId,
      url: request.url,
    } satisfies LayersTileFetchMessage,
    NMAPS_ORIGIN,
  )
}

export const postLayersTileData = (response: LayersTileDataResponse): void => {
  if (typeof window === 'undefined') return
  const message: LayersTileDataMessage = {
    type: LAYERS_TILE_DATA_TYPE,
    requestId: response.requestId,
    ok: response.ok,
  }
  if (response.dataUrl !== undefined) {
    message.dataUrl = response.dataUrl
  }
  window.postMessage(message, NMAPS_ORIGIN)
}

export const parseLayersTileFetch = (data: unknown): LayersTileFetchRequest | null => {
  if (!data || typeof data !== 'object') return null
  const message = data as Partial<LayersTileFetchMessage>
  if (message.type !== LAYERS_TILE_FETCH_TYPE) return null
  if (typeof message.requestId !== 'string' || !message.requestId) return null
  if (typeof message.url !== 'string' || !message.url) return null
  return { requestId: message.requestId, url: message.url }
}

export const parseLayersTileData = (data: unknown): LayersTileDataResponse | null => {
  if (!data || typeof data !== 'object') return null
  const message = data as Partial<LayersTileDataMessage>
  if (message.type !== LAYERS_TILE_DATA_TYPE) return null
  if (typeof message.requestId !== 'string' || !message.requestId) return null
  const response: LayersTileDataResponse = {
    requestId: message.requestId,
    ok: message.ok === true,
  }
  if (typeof message.dataUrl === 'string') {
    response.dataUrl = message.dataUrl
  }
  return response
}

export const isLayersRequest = (data: unknown): boolean =>
  Boolean(data) &&
  typeof data === 'object' &&
  (data as { type?: unknown }).type === LAYERS_REQUEST_TYPE

export const isLayersDispose = (data: unknown): boolean =>
  Boolean(data) &&
  typeof data === 'object' &&
  (data as { type?: unknown }).type === LAYERS_DISPOSE_TYPE

const isLayerLike = (value: unknown): value is Layer => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  if (typeof record.id !== 'string' || !record.id) return false
  if (typeof record.name !== 'string') return false
  if (record.kind === 'local') return true
  if (record.kind !== 'xyz' && record.kind !== 'wms') return false
  return typeof record.url === 'string'
}

const isGeometryLike = (value: unknown): value is LayerGeometry => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return Array.isArray(record.points) && Array.isArray(record.paths)
}

export const parseLayersSnapshot = (raw: unknown): LayersRenderSnapshot | null => {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Partial<LayersRenderMessage>
  if (data.type !== LAYERS_MESSAGE_TYPE) return null
  const snapshot = data.snapshot
  if (!snapshot || typeof snapshot !== 'object' || !Array.isArray(snapshot.layers)) return null
  const layers: LayersRenderLayer[] = []
  for (const item of snapshot.layers) {
    if (!item || typeof item !== 'object') continue
    const record = item as { layer?: unknown; geometry?: unknown }
    if (!isLayerLike(record.layer)) continue
    if (record.geometry !== undefined && !isGeometryLike(record.geometry)) continue
    layers.push({
      layer: record.layer,
      geometry: record.geometry as LayerGeometry | undefined,
    })
  }
  return {
    revision: typeof snapshot.revision === 'number' ? snapshot.revision : 0,
    layers,
  }
}

export const parseLayersTileStatus = (data: unknown): LayersTileStatus | null => {
  if (!data || typeof data !== 'object') return null
  const message = data as Partial<LayersTileStatusMessage>
  if (message.type !== LAYERS_TILE_STATUS_MESSAGE) return null
  if (typeof message.layerId !== 'string' || !message.layerId) return null
  if (message.status !== 'ok' && message.status !== 'error') return null
  return { layerId: message.layerId, status: message.status }
}

export const parseLayersTileStatusAction = (data: unknown): LayersTileStatus | null => {
  if (!data || typeof data !== 'object') return null
  const message = data as Partial<LayersTileStatusActionMessage>
  if (message.action !== LAYERS_TILE_STATUS_ACTION) return null
  if (typeof message.layerId !== 'string' || !message.layerId) return null
  if (message.status !== 'ok' && message.status !== 'error') return null
  return { layerId: message.layerId, status: message.status }
}

export const isLayersTileStatusRequestMessage = (
  data: unknown,
): data is LayersTileStatusRequestMessage =>
  Boolean(data) &&
  typeof data === 'object' &&
  (data as { action?: unknown }).action === LAYERS_TILE_STATUS_REQUEST_ACTION
