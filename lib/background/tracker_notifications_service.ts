import { browser } from 'wxt/browser'
import type { MessageHandler } from '@/lib/background/message_router'
import { runBackgroundTask } from '@/lib/background/tasks'
import { createTranslator, getBackgroundLocale, type Locale } from '@/lib/i18n'
import { MAP_ORIGIN, MAP_TAB_URL_PATTERN } from '@/lib/map_tab'
import { isTrustedNmapsContentSender, logRejectedMessage } from '@/lib/message_auth'
import { hasNotificationsPermission } from '@/lib/object_tracker/notifications_permission'
import {
  OPEN_TRACKER_PANEL_ACTION,
  TRACKER_NOTIFICATION_ID_PREFIX,
  TRACKER_NOTIFY_COMMITS_ACTION,
  TRACKER_SET_BADGE_ACTION,
} from '@/lib/object_tracker/protocol'
import type { CommitAction } from '@/lib/object_tracker/types'
import { waitForTabReady } from './tab_navigation'

type ActionApi = {
  setBadgeText?: (details: { text: string }) => Promise<void> | void
  setBadgeBackgroundColor?: (details: { color: string }) => Promise<void> | void
  setBadgeTextColor?: (details: { color: string }) => Promise<void> | void
}

type NotificationCreateOptions = {
  type: 'basic'
  iconUrl: string
  title: string
  message: string
}

type NotificationsApi = {
  create?: (id: string, options: NotificationCreateOptions) => unknown
  clear?: (id: string) => unknown
  onClicked?: {
    addListener: (callback: (notificationId: string) => void) => void
  }
}

type TrackerNotificationInput = {
  key: string
  objectId: string
  objectTitle: string
  commitId: string
  action: CommitAction
  authorName: string | null
  summary: string
}

const BADGE_BACKGROUND = '#ffdb4d'
const BADGE_TEXT_COLOR = '#000000'
const BADGE_MAX_DIGITS = 3
const NOTIFICATION_ICON_PATH = '/icon/128.png'
let notificationClicksInitialized = false

const getActionApi = (): ActionApi | null => {
  const candidate = browser as unknown as { action?: ActionApi; browserAction?: ActionApi }
  return candidate.action ?? candidate.browserAction ?? null
}

const getNotificationsApi = (): NotificationsApi | null => {
  const candidate = browser as unknown as { notifications?: NotificationsApi }
  return candidate.notifications ?? null
}

export const setExtensionBadge = async (count: number): Promise<void> => {
  const action = getActionApi()
  if (!action?.setBadgeText) return

  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
  const text = safeCount > 0 ? String(safeCount).slice(0, BADGE_MAX_DIGITS) : ''
  try {
    await action.setBadgeText({ text })
    if (safeCount > 0) {
      await action.setBadgeBackgroundColor?.({ color: BADGE_BACKGROUND })
      await action.setBadgeTextColor?.({ color: BADGE_TEXT_COLOR })
    }
  } catch (error: unknown) {
    console.warn('[yamapper] object tracker badge failed:', error)
  }
}

const formatNotificationAction = (
  action: CommitAction,
  t: ReturnType<typeof createTranslator>,
): string => {
  switch (action) {
    case 'object-created':
      return t('objectTracker.notificationActionCreated')
    case 'object-deleted':
      return t('objectTracker.notificationActionDeleted')
    default:
      return t('objectTracker.notificationActionModified')
  }
}

export const buildTrackerNotificationContent = (
  payload: TrackerNotificationInput,
  locale: Locale,
): { title: string; message: string } => {
  const t = createTranslator(locale)
  const action = formatNotificationAction(payload.action, t)
  const author = payload.authorName?.trim() || t('objectTracker.notificationUnknownAuthor')
  const message = payload.summary.trim()
    ? t('objectTracker.notificationBodyWithSummary', {
        action,
        author,
        summary: payload.summary.trim(),
      })
    : t('objectTracker.notificationBody', { action, author })
  return {
    title: t('objectTracker.notificationTitle', { object: payload.objectTitle }),
    message,
  }
}

export type TrackerNotificationDeps = {
  notifications?: NotificationsApi | null
  hasPermission?: () => Promise<boolean>
  iconUrl?: () => string
}

export const showTrackerNotifications = async ({
  payloads,
  locale,
  deps = {},
}: {
  payloads: readonly TrackerNotificationInput[]
  locale: Locale
  deps?: TrackerNotificationDeps
}): Promise<{ ok: boolean; shown: number; reason?: 'NO_PERMISSION' | 'UNAVAILABLE' }> => {
  if (payloads.length === 0) return { ok: true, shown: 0 }

  const hasPermission = await (deps.hasPermission ?? hasNotificationsPermission)()
  if (!hasPermission) {
    return { ok: false, shown: 0, reason: 'NO_PERMISSION' }
  }

  const notifications =
    deps.notifications === undefined ? getNotificationsApi() : deps.notifications
  if (!notifications?.create) {
    return { ok: false, shown: 0, reason: 'UNAVAILABLE' }
  }

  let iconUrl = ''
  try {
    iconUrl = deps.iconUrl ? deps.iconUrl() : browser.runtime.getURL(NOTIFICATION_ICON_PATH)
  } catch {
    iconUrl = ''
  }

  let shown = 0
  for (const payload of payloads) {
    const content = buildTrackerNotificationContent(payload, locale)
    const notificationId = `${TRACKER_NOTIFICATION_ID_PREFIX}${payload.objectId}-${payload.commitId}`
    try {
      await notifications.create(notificationId, {
        type: 'basic',
        iconUrl,
        title: content.title,
        message: content.message,
      })
      shown += 1
    } catch (error: unknown) {
      console.warn('[yamapper] object tracker notification failed:', error)
    }
  }

  return { ok: true, shown }
}

const parseNotificationInputs = (value: unknown): TrackerNotificationInput[] => {
  if (!Array.isArray(value)) return []
  const result: TrackerNotificationInput[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    if (
      typeof record.key !== 'string' ||
      typeof record.objectId !== 'string' ||
      typeof record.objectTitle !== 'string' ||
      typeof record.commitId !== 'string' ||
      typeof record.action !== 'string'
    ) {
      continue
    }
    result.push({
      key: record.key,
      objectId: record.objectId,
      objectTitle: record.objectTitle,
      commitId: record.commitId,
      action: record.action as CommitAction,
      authorName: typeof record.authorName === 'string' ? record.authorName : null,
      summary: typeof record.summary === 'string' ? record.summary : '',
    })
  }
  return result
}

export const handleSetTrackerBadge: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedNmapsContentSender(sender)) {
    logRejectedMessage(TRACKER_SET_BADGE_ACTION, sender)
    sendResponse({ ok: false })
    return true
  }
  const count = typeof message.count === 'number' ? message.count : 0
  const task = setExtensionBadge(count).then(() => sendResponse({ ok: true }))
  runBackgroundTask(task, TRACKER_SET_BADGE_ACTION)
  return true
}

export const handleNotifyTrackerCommits: MessageHandler = (message, sender, sendResponse) => {
  if (!isTrustedNmapsContentSender(sender)) {
    logRejectedMessage(TRACKER_NOTIFY_COMMITS_ACTION, sender)
    sendResponse({ ok: false, shown: 0 })
    return true
  }
  const payloads = parseNotificationInputs(message.commits)
  const locale = getBackgroundLocale(message)
  const task = showTrackerNotifications({ payloads, locale }).then(sendResponse)
  runBackgroundTask(task, TRACKER_NOTIFY_COMMITS_ACTION)
  return true
}

/** Открывает вкладку карты и активирует в ней «Мои объекты». */
export const openObjectTrackerPanel = async (): Promise<void> => {
  try {
    const mapTabs = await browser.tabs.query({ url: MAP_TAB_URL_PATTERN })
    let target = mapTabs.find((tab) => tab.id !== undefined) ?? null

    if (target?.id !== undefined) {
      await browser.tabs.update(target.id, { active: true })
      if (target.windowId !== undefined) {
        await browser.windows.update(target.windowId, { focused: true })
      }
    } else {
      const created = await browser.tabs.create({ url: `${MAP_ORIGIN}/`, active: true })
      if (created.id === undefined) return
      target = await waitForTabReady(created.id)
    }

    if (target?.id !== undefined) {
      await browser.tabs.sendMessage(target.id, { action: OPEN_TRACKER_PANEL_ACTION })
    }
  } catch (error: unknown) {
    console.warn('[yamapper] open object tracker panel failed:', error)
  }
}

export const handleTrackerNotificationClicked = async (notificationId: string): Promise<void> => {
  if (!notificationId.startsWith(TRACKER_NOTIFICATION_ID_PREFIX)) return
  const notifications = getNotificationsApi()
  try {
    await notifications?.clear?.(notificationId)
  } catch {
    // Очистка уведомления необязательна.
  }
  await openObjectTrackerPanel()
}

export const initTrackerNotificationClicks = (): void => {
  if (notificationClicksInitialized) return
  const notifications = getNotificationsApi()
  if (!notifications?.onClicked?.addListener) return
  notificationClicksInitialized = true
  notifications.onClicked.addListener((notificationId) => {
    void handleTrackerNotificationClicked(notificationId)
  })
}
