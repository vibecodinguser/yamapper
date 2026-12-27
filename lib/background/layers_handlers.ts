import type { MessageHandler } from '@/lib/background/message_router'
import { runBackgroundTask } from '@/lib/background/tasks'
import { getErrorMessage } from '@/lib/errors'
import {
  deleteLayerGeometry,
  listLayerGeometryInfo,
  loadLayerGeometry,
  saveLayerGeometry,
} from '@/lib/layers/geometry_store'
import type { LayerGeometry } from '@/lib/layers/model'
import {
  DELETE_LAYER_GEOMETRY_ACTION,
  FETCH_LAYER_TILE_ACTION,
  GET_LAYER_GEOMETRY_ACTION,
  LIST_LAYER_GEOMETRY_ACTION,
  SAVE_LAYER_GEOMETRY_ACTION,
} from '@/lib/layers/protocol'
import { getStoredLayersState } from '@/lib/layers/storage'
import { buildTileDataUrl } from '@/lib/layers/tile_data'
import { isTileUrlAllowedByLayers } from '@/lib/layers/tile_url'
import {
  isTrustedNmapsOrPanelSender,
  isTrustedPanelSender,
  logRejectedMessage,
} from '@/lib/message_auth'

/**
 * Отдаёт изолированному миру геометрию локального слоя из IndexedDB.
 *
 * IndexedDB принадлежит origin расширения, поэтому content script читает
 * геометрию через background, а не напрямую.
 */
export const handleGetLayerGeometry: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedNmapsOrPanelSender(sender)) {
    logRejectedMessage(GET_LAYER_GEOMETRY_ACTION, sender)
    sendResponse({ ok: false, geometry: null })
    return true
  }

  const layerId = typeof message.layerId === 'string' ? message.layerId : null
  const task = (async function getLayerGeometry() {
    if (!layerId) {
      sendResponse({ ok: false, geometry: null })
      return
    }
    try {
      const geometry = await loadLayerGeometry(layerId)
      sendResponse({ ok: true, geometry })
    } catch (error: unknown) {
      console.warn('[yamapper] getLayerGeometry failed:', error)
      sendResponse({
        ok: false,
        geometry: null,
        error: getErrorMessage(error, 'Не удалось прочитать геометрию слоя'),
      })
    }
  })()
  runBackgroundTask(task, GET_LAYER_GEOMETRY_ACTION)
  return true
}

const isLayerGeometry = (value: unknown): value is LayerGeometry => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return Array.isArray(record.points) && Array.isArray(record.paths)
}

/**
 * Сохраняет геометрию слоя по просьбе попапа.
 *
 * Вся работа с IndexedDB идёт через background, чтобы попап в iframe и
 * content script гарантированно видели одни и те же данные.
 */
export const handleSaveLayerGeometry: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(SAVE_LAYER_GEOMETRY_ACTION, sender)
    sendResponse({ ok: false })
    return true
  }

  const layerId = typeof message.layerId === 'string' ? message.layerId : null
  const geometry = message.geometry
  const task = (async function saveGeometry() {
    if (!layerId || !isLayerGeometry(geometry)) {
      sendResponse({ ok: false })
      return
    }
    try {
      const byteSize = await saveLayerGeometry(layerId, geometry)
      sendResponse({ ok: true, byteSize })
    } catch (error: unknown) {
      console.warn('[yamapper] saveLayerGeometry failed:', error)
      sendResponse({
        ok: false,
        error: getErrorMessage(error, 'Не удалось сохранить геометрию слоя'),
      })
    }
  })()
  runBackgroundTask(task, SAVE_LAYER_GEOMETRY_ACTION)
  return true
}

export const handleDeleteLayerGeometry: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(DELETE_LAYER_GEOMETRY_ACTION, sender)
    sendResponse({ ok: false })
    return true
  }

  const layerId = typeof message.layerId === 'string' ? message.layerId : null
  const task = (async function deleteGeometry() {
    if (!layerId) {
      sendResponse({ ok: false })
      return
    }
    try {
      await deleteLayerGeometry(layerId)
      sendResponse({ ok: true })
    } catch (error: unknown) {
      console.warn('[yamapper] deleteLayerGeometry failed:', error)
      sendResponse({ ok: false })
    }
  })()
  runBackgroundTask(task, DELETE_LAYER_GEOMETRY_ACTION)
  return true
}

export const handleListLayerGeometry: MessageHandler = (_message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(LIST_LAYER_GEOMETRY_ACTION, sender)
    sendResponse({ ok: false, info: [] })
    return true
  }

  const task = (async function listGeometry() {
    try {
      const info = await listLayerGeometryInfo()
      sendResponse({ ok: true, info })
    } catch (error: unknown) {
      console.warn('[yamapper] listLayerGeometryInfo failed:', error)
      sendResponse({ ok: false, info: [] })
    }
  })()
  runBackgroundTask(task, LIST_LAYER_GEOMETRY_ACTION)
  return true
}

const TILE_FETCH_TIMEOUT_MS = 15_000
const TILE_MAX_BYTES = 10 * 1024 * 1024

const normalizeImageContentType = (value: string | null): string | null => {
  const type = (value ?? '').split(';')[0].trim().toLowerCase()
  return type.startsWith('image/') ? type : null
}

/**
 * Скачивает тайл в фоне и отдаёт его data URL.
 *
 * Страница редактора запрещает чужие картинки своей CSP, поэтому MAIN-мир
 * не может загрузить внешний тайл напрямую. Фон скачивает только URL,
 * совпадающие с добавленными подложками, и только картинки.
 */
export const handleFetchLayerTile: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedNmapsOrPanelSender(sender)) {
    logRejectedMessage(FETCH_LAYER_TILE_ACTION, sender)
    sendResponse({ ok: false })
    return true
  }

  const url = typeof message.url === 'string' ? message.url : ''
  const task = (async function fetchLayerTile() {
    if (!url) {
      sendResponse({ ok: false })
      return
    }
    try {
      const state = await getStoredLayersState()
      if (!isTileUrlAllowedByLayers(url, state.layers)) {
        sendResponse({ ok: false })
        return
      }
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), TILE_FETCH_TIMEOUT_MS)
      try {
        const response = await fetch(url, {
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: controller.signal,
        })
        if (!response.ok) {
          sendResponse({ ok: false })
          return
        }
        const contentType = normalizeImageContentType(response.headers.get('content-type'))
        if (!contentType) {
          sendResponse({ ok: false })
          return
        }
        const buffer = await response.arrayBuffer()
        if (buffer.byteLength === 0 || buffer.byteLength > TILE_MAX_BYTES) {
          sendResponse({ ok: false })
          return
        }
        sendResponse({ ok: true, dataUrl: buildTileDataUrl(buffer, contentType) })
      } finally {
        clearTimeout(timer)
      }
    } catch (error: unknown) {
      console.warn('[yamapper] fetchLayerTile failed:', error)
      sendResponse({ ok: false })
    }
  })()
  runBackgroundTask(task, FETCH_LAYER_TILE_ACTION)
  return true
}
