import type { CommitAction, ObjectCommit, TrackedObject } from './types'

export type TrackerNotificationAction = 'created' | 'modified' | 'deleted'

export type TrackerNotificationSettings = {
  enabled: boolean
  actions: Record<TrackerNotificationAction, boolean>
  pollIntervalMinutes: number
}

export type TrackerNotificationPayload = {
  key: string
  objectId: string
  objectTitle: string
  commitId: string
  action: CommitAction
  authorName: string | null
  summary: string
}

export const TRACKER_NOTIFICATION_SETTINGS_KEY = 'object_tracker_notifications'
export const TRACKER_POLL_INTERVAL_OPTIONS = [15, 30, 60, 180] as const
export const DEFAULT_TRACKER_POLL_INTERVAL_MINUTES = 180

export const DEFAULT_TRACKER_NOTIFICATION_SETTINGS: TrackerNotificationSettings = {
  enabled: false,
  actions: { created: true, modified: true, deleted: true },
  pollIntervalMinutes: DEFAULT_TRACKER_POLL_INTERVAL_MINUTES,
}

const normalizePollInterval = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_TRACKER_POLL_INTERVAL_MINUTES
  }
  const known = TRACKER_POLL_INTERVAL_OPTIONS.find((option) => option === value)
  if (known !== undefined) return known
  return Math.min(24 * 60, Math.max(1, Math.round(value)))
}

/** Приводит сырое значение из storage.sync к валидным настройкам. */
export const normalizeTrackerNotificationSettings = (
  value: unknown,
): TrackerNotificationSettings => {
  const defaults = DEFAULT_TRACKER_NOTIFICATION_SETTINGS
  if (!value || typeof value !== 'object') return defaults
  const record = value as Record<string, unknown>
  const rawActions =
    record.actions && typeof record.actions === 'object'
      ? (record.actions as Record<string, unknown>)
      : {}

  return {
    enabled: typeof record.enabled === 'boolean' ? record.enabled : defaults.enabled,
    actions: {
      created:
        typeof rawActions.created === 'boolean' ? rawActions.created : defaults.actions.created,
      modified:
        typeof rawActions.modified === 'boolean' ? rawActions.modified : defaults.actions.modified,
      deleted:
        typeof rawActions.deleted === 'boolean' ? rawActions.deleted : defaults.actions.deleted,
    },
    pollIntervalMinutes: normalizePollInterval(record.pollIntervalMinutes),
  }
}

export const getNotificationActionKind = (
  action: CommitAction,
): TrackerNotificationAction | null => {
  switch (action) {
    case 'object-created':
      return 'created'
    case 'object-modified':
      return 'modified'
    case 'object-deleted':
      return 'deleted'
    default:
      return null
  }
}

export const isNotificationActionAllowed = (
  action: CommitAction,
  settings: TrackerNotificationSettings,
): boolean => {
  const kind = getNotificationActionKind(action)
  return kind !== null && settings.actions[kind]
}

export const notificationDedupeKey = (objectId: string, commitId: string): string =>
  `${objectId}:${commitId}`

/** Готовит данные для уведомлений из новых коммитов и списка наблюдаемых объектов. */
export const buildTrackerNotificationPayloads = (
  commits: readonly ObjectCommit[],
  objects: readonly TrackedObject[],
): TrackerNotificationPayload[] => {
  const objectsById = new Map(objects.map((object) => [object.id, object]))
  const payloads: TrackerNotificationPayload[] = []

  for (const commit of commits) {
    const kind = getNotificationActionKind(commit.action)
    if (!kind) continue
    const object = objectsById.get(commit.objectId)
    const title =
      object?.title && object.title !== object.id ? object.title : `Объект ${commit.objectId}`
    payloads.push({
      key: notificationDedupeKey(commit.objectId, commit.id),
      objectId: commit.objectId,
      objectTitle: title,
      commitId: commit.id,
      action: commit.action,
      authorName: commit.author?.displayName ?? null,
      summary: commit.summary,
    })
  }
  return payloads
}

/** Отбирает уведомления по фильтру действий и уже отправленным. */
export const selectNotificationsToSend = ({
  payloads,
  settings,
  notifiedKeys,
}: {
  payloads: readonly TrackerNotificationPayload[]
  settings: TrackerNotificationSettings
  notifiedKeys: ReadonlySet<string>
}): TrackerNotificationPayload[] => {
  if (!settings.enabled) return []
  return payloads.filter(
    (payload) =>
      !notifiedKeys.has(payload.key) && isNotificationActionAllowed(payload.action, settings),
  )
}
