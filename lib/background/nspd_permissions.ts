import { browser } from 'wxt/browser'
import type { MessageHandler } from '@/lib/background/message_router'
import { relayMessageToMapTabs } from '@/lib/background/relay_sender'
import { logBackgroundTaskFailure } from '@/lib/background/tasks'
import { isTrustedNmapsContentSender, logRejectedMessage } from '@/lib/message_auth'
import { hasNspdHostAccess } from '@/lib/nspd/content_scripts'
import {
  GET_NSPD_PERMISSIONS_ACTION,
  NSPD_PERMISSIONS_CHANGED_ACTION,
} from '@/lib/nspd/permission_protocol'

/**
 * Состояние доступа к nspd.gov.ru для контент-скрипта кнопки НСПД.
 *
 * `permissions.contains` в контент-скрипте недоступен, поэтому оверлей над
 * кнопкой существует только тогда, когда доступа нет, а узнать об этом можно
 * лишь в фоне.
 */
export const handleGetNspdPermissions: MessageHandler = (_message, sender, sendResponse) => {
  if (!isTrustedNmapsContentSender(sender)) {
    logRejectedMessage(GET_NSPD_PERMISSIONS_ACTION, sender)
    sendResponse({ granted: false })
    return true
  }

  hasNspdHostAccess()
    .then((granted) => sendResponse({ granted }))
    .catch(() => sendResponse({ granted: false }))
  return true
}

/**
 * Сообщает вкладкам карты, что доступ к nspd.gov.ru изменился.
 *
 * Выдача может прийти из попапа настроек или из оверлея над кнопкой, а также
 * доступ могут отозвать в настройках браузера. Контент-скрипт должен снять
 * оверлей или вернуть его без перезагрузки страницы.
 */
export const broadcastNspdPermissions = async (): Promise<void> => {
  const granted = await hasNspdHostAccess()
  const message = { action: NSPD_PERMISSIONS_CHANGED_ACTION, granted }
  browser.runtime.sendMessage(message).catch(() => {})
  await relayMessageToMapTabs({}, message)
}

export const initNspdPermissionsBroadcast = (): void => {
  const handlePermissionsChanged = (): void => {
    broadcastNspdPermissions().catch((error: unknown) => {
      logBackgroundTaskFailure('nspd permissions broadcast', error)
    })
  }

  browser.permissions.onAdded.addListener(handlePermissionsChanged)
  browser.permissions.onRemoved.addListener(handlePermissionsChanged)
}
