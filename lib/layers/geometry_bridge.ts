/**
 * Операции с геометрией локальных слоёв из попапа через background.
 *
 * IndexedDB живёт в origin расширения, но попап открыт в iframe на странице
 * карты. Чтобы запись и чтение шли в одном контексте, попап не обращается к
 * IndexedDB напрямую, а просит background.
 */

import { browser } from 'wxt/browser'
import type { LayerGeometryInfo } from './geometry_store'
import type { LayerGeometry } from './model'
import {
  DELETE_LAYER_GEOMETRY_ACTION,
  LIST_LAYER_GEOMETRY_ACTION,
  SAVE_LAYER_GEOMETRY_ACTION,
} from './protocol'

type SaveResponse = { ok?: unknown; byteSize?: unknown } | null | undefined
type ListResponse = { ok?: unknown; info?: unknown } | null | undefined

const isGeometryInfo = (value: unknown): value is LayerGeometryInfo => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return typeof record.id === 'string' && typeof record.byteSize === 'number'
}

export const saveLayerGeometryThroughBackground = async (
  layerId: string,
  geometry: LayerGeometry,
): Promise<number> => {
  const response = (await browser.runtime.sendMessage({
    action: SAVE_LAYER_GEOMETRY_ACTION,
    layerId,
    geometry,
  })) as SaveResponse
  if (response?.ok !== true || typeof response.byteSize !== 'number') {
    throw new Error('Не удалось сохранить геометрию слоя')
  }
  return response.byteSize
}

export const deleteLayerGeometryThroughBackground = async (layerId: string): Promise<void> => {
  await browser.runtime.sendMessage({
    action: DELETE_LAYER_GEOMETRY_ACTION,
    layerId,
  })
}

export const listLayerGeometryInfoThroughBackground = async (): Promise<LayerGeometryInfo[]> => {
  const response = (await browser.runtime.sendMessage({
    action: LIST_LAYER_GEOMETRY_ACTION,
  })) as ListResponse
  if (response?.ok !== true || !Array.isArray(response.info)) {
    throw new Error('Не удалось получить список геометрии слоёв')
  }
  return response.info.filter(isGeometryInfo)
}
