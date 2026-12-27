import type { MessageHandler } from '@/lib/background/message_router'
import { runBackgroundTask } from '@/lib/background/tasks'
import { getErrorMessage } from '@/lib/errors'
import { loadLayerGeometry } from '@/lib/layers/geometry_store'
import { GET_LAYER_GEOMETRY_ACTION } from '@/lib/layers/protocol'
import { isTrustedNmapsOrPanelSender, logRejectedMessage } from '@/lib/message_auth'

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
