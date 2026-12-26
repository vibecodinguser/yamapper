import { browser } from 'wxt/browser'
import {
  GET_YANDEX_PERMISSIONS_ACTION,
  NOTES_PERMISSION_CLICKED_MESSAGE,
  NOTES_PERMISSION_DENIED_MESSAGE,
  NOTES_PERMISSION_GRANTED_MESSAGE,
  NOTES_PERMISSION_HOVER_MESSAGE,
  NOTES_PERMISSION_READY_MESSAGE,
  YANDEX_PERMISSIONS_CHANGED_ACTION,
} from '@/lib/notes_permission/protocol'
import { createPermissionOverlay } from '@/lib/permission_overlay/overlay'

export const NOTEBOOK_EXPORT_PERMISSION_OVERLAY_ID = 'yamapper-notebook-export-permission-overlay'

const getFrameUrl = (): string | null => {
  try {
    return browser.runtime.getURL('/notes-permission.html')
  } catch {
    return null
  }
}

/**
 * Прозрачный приёмник клика над кнопкой экспорта, пока нет разрешений
 * Яндекса. Страница рецепта та же, что у заметок: ей доступен
 * `permissions.request`, и клик по ней сразу открывает диалог.
 */
const overlay = createPermissionOverlay({
  frameId: NOTEBOOK_EXPORT_PERMISSION_OVERLAY_ID,
  getFrameUrl,
  getGrantedAction: GET_YANDEX_PERMISSIONS_ACTION,
  changedAction: YANDEX_PERMISSIONS_CHANGED_ACTION,
  messages: {
    ready: NOTES_PERMISSION_READY_MESSAGE,
    clicked: NOTES_PERMISSION_CLICKED_MESSAGE,
    hover: NOTES_PERMISSION_HOVER_MESSAGE,
    granted: NOTES_PERMISSION_GRANTED_MESSAGE,
    denied: NOTES_PERMISSION_DENIED_MESSAGE,
  },
})

export const syncNotebookExportPermissionOverlay = (
  button: HTMLButtonElement | null,
  nextContext?: Parameters<typeof overlay.sync>[1],
): void => {
  overlay.sync(button, nextContext)
}

export const destroyNotebookExportPermissionOverlay = (): void => {
  overlay.destroy()
}
