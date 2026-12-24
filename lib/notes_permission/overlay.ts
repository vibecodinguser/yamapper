import { browser } from 'wxt/browser'
import { createPermissionOverlay } from '@/lib/permission_overlay/overlay'
import {
  GET_YANDEX_PERMISSIONS_ACTION,
  NOTES_PERMISSION_CLICKED_MESSAGE,
  NOTES_PERMISSION_DENIED_MESSAGE,
  NOTES_PERMISSION_GRANTED_MESSAGE,
  NOTES_PERMISSION_HOVER_MESSAGE,
  NOTES_PERMISSION_OVERLAY_ID,
  NOTES_PERMISSION_READY_MESSAGE,
  YANDEX_PERMISSIONS_CHANGED_ACTION,
} from './protocol'

/**
 * Прозрачный оверлей над кнопкой заметок, пока нет разрешений Яндекса.
 * Подробности механизма — в `createPermissionOverlay`.
 */

const getFrameUrl = (): string | null => {
  try {
    return browser.runtime.getURL('/notes-permission.html')
  } catch {
    // Контекст расширения мог быть инвалидирован при перезагрузке — тогда
    // оверлея просто не будет.
    return null
  }
}

const overlay = createPermissionOverlay({
  frameId: NOTES_PERMISSION_OVERLAY_ID,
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

/**
 * Привязывает оверлей к актуальной кнопке заметок.
 *
 * Вызывается при каждой сборке тулбара: кнопка пересоздаётся редактором, а
 * состояние разрешений меняется без перезагрузки страницы.
 */
export const syncNotesPermissionOverlay = (
  button: HTMLButtonElement | null,
  nextContext?: Parameters<typeof overlay.sync>[1],
): void => {
  overlay.sync(button, nextContext)
}

/** Снимает оверлей и подписки: вызывается при остановке контент-скрипта. */
export const destroyNotesPermissionOverlay = (): void => {
  overlay.destroy()
}
