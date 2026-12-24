import { browser } from 'wxt/browser'
import { createPermissionOverlay } from '@/lib/permission_overlay/overlay'
import {
  GET_NSPD_PERMISSIONS_ACTION,
  NSPD_PERMISSION_CLICKED_MESSAGE,
  NSPD_PERMISSION_DENIED_MESSAGE,
  NSPD_PERMISSION_GRANTED_MESSAGE,
  NSPD_PERMISSION_HOVER_MESSAGE,
  NSPD_PERMISSION_OVERLAY_ID,
  NSPD_PERMISSION_READY_MESSAGE,
  NSPD_PERMISSIONS_CHANGED_ACTION,
} from './permission_protocol'

const getFrameUrl = (): string | null => {
  try {
    return browser.runtime.getURL('/nspd-permission.html')
  } catch {
    // Контекст расширения мог быть инвалидирован при перезагрузке.
    return null
  }
}

const overlay = createPermissionOverlay({
  frameId: NSPD_PERMISSION_OVERLAY_ID,
  getFrameUrl,
  getGrantedAction: GET_NSPD_PERMISSIONS_ACTION,
  changedAction: NSPD_PERMISSIONS_CHANGED_ACTION,
  messages: {
    ready: NSPD_PERMISSION_READY_MESSAGE,
    clicked: NSPD_PERMISSION_CLICKED_MESSAGE,
    hover: NSPD_PERMISSION_HOVER_MESSAGE,
    granted: NSPD_PERMISSION_GRANTED_MESSAGE,
    denied: NSPD_PERMISSION_DENIED_MESSAGE,
  },
})

/** Привязывает оверлей запроса доступа к кнопке НСПД. */
export const syncNspdPermissionOverlay = (
  button: HTMLButtonElement | null,
  nextContext?: Parameters<typeof overlay.sync>[1],
): void => {
  overlay.sync(button, nextContext)
}

/** Снимает оверлей НСПД и его подписки. */
export const destroyNspdPermissionOverlay = (): void => {
  overlay.destroy()
}
