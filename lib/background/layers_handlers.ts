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
import { searchNspdCadastralObject } from '@/lib/layers/nspd_search'
import {
  DELETE_LAYER_GEOMETRY_ACTION,
  FETCH_LAYER_TILE_ACTION,
  GET_LAYER_GEOMETRY_ACTION,
  LIST_LAYER_GEOMETRY_ACTION,
  SAVE_LAYER_GEOMETRY_ACTION,
  SEARCH_NSPD_CADASTRAL_ACTION,
} from '@/lib/layers/protocol'
import { getStoredLayersState } from '@/lib/layers/storage'
import { fetchTileAsDataUrl } from '@/lib/layers/tile_fetch'
import { isTileUrlAllowedByLayers } from '@/lib/layers/tile_url'
import {
  isTrustedNmapsOrPanelSender,
  isTrustedPanelSender,
  logRejectedMessage,
} from '@/lib/message_auth'
import { hasNspdApiAccess } from '@/lib/nspd/content_scripts'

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

/**
 * Запасная загрузка тайла в фоне, когда изолированный мир не смог скачать
 * его сам. Фон скачивает только URL, совпадающие с добавленными подложками,
 * и только картинки. Referer здесь не отправляется, поэтому для серверов с
 * проверкой Referer основной путь — запрос из изолированного мира.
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
      const dataUrl = await fetchTileAsDataUrl(url, { referrerPolicy: 'no-referrer' })
      sendResponse({ ok: true, dataUrl })
    } catch (error: unknown) {
      console.warn('[yamapper] fetchLayerTile failed:', error)
      sendResponse({ ok: false })
    }
  })()
  runBackgroundTask(task, FETCH_LAYER_TILE_ACTION)
  return true
}

/**
 * Ищет кадастровый объект в НСПД по просьбе попапа слоёв.
 *
 * Внешний запрос уходит только после явного действия пользователя и при
 * выданном необязательном разрешении на `nspd.gov.ru`.
 */
export const handleSearchNspdCadastral: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedPanelSender(sender)) {
    logRejectedMessage(SEARCH_NSPD_CADASTRAL_ACTION, sender)
    sendResponse({ ok: false, error: 'FAILED' })
    return true
  }

  const query = typeof message.query === 'string' ? message.query : ''
  const task = (async function searchNspdCadastral() {
    try {
      if (!(await hasNspdApiAccess())) {
        sendResponse({ ok: false, error: 'PERMISSION_REQUIRED' })
        return
      }
      const outcome = await searchNspdCadastralObject(query)
      if (outcome.ok) {
        sendResponse({ ok: true, result: outcome.result })
        return
      }
      sendResponse({ ok: false, error: outcome.error })
    } catch (error: unknown) {
      console.warn('[yamapper] searchNspdCadastral failed:', error)
      sendResponse({ ok: false, error: 'FAILED' })
    }
  })()
  runBackgroundTask(task, SEARCH_NSPD_CADASTRAL_ACTION)
  return true
}
