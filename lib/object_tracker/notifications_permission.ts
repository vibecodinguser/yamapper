import { type Browser, browser } from 'wxt/browser'

type ManifestPermission = Browser.runtime.ManifestPermission

export const NOTIFICATIONS_PERMISSION_REQUEST: { permissions: ManifestPermission[] } = {
  permissions: ['notifications'],
}

export const hasNotificationsPermission = async (): Promise<boolean> => {
  try {
    const granted = await browser.permissions.contains(NOTIFICATIONS_PERMISSION_REQUEST)
    return Boolean(granted)
  } catch {
    return false
  }
}

/** Запрашивает разрешение на уведомления под клик пользователя. */
export const requestNotificationsPermission = async (): Promise<boolean> => {
  try {
    const granted = await browser.permissions.request(NOTIFICATIONS_PERMISSION_REQUEST)
    return Boolean(granted)
  } catch (error: unknown) {
    console.warn('[yamapper] notifications permissions.request failed:', error)
    return false
  }
}
