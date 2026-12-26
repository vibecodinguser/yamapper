import { browser } from 'wxt/browser'
import {
  normalizeTrackerNotificationSettings,
  TRACKER_NOTIFICATION_SETTINGS_KEY,
  type TrackerNotificationSettings,
} from './notifications'
import {
  MAX_TRACKED_OBJECTS,
  type ObjectCommit,
  type TrackedObject,
  type TrackerLocalState,
  type TrackerSettings,
} from './types'

export const TRACKER_ENABLED_KEY = 'object_tracker_enabled'
export const TRACKER_OBJECTS_KEY = 'object_tracker_objects'
const TRACKER_READ_MARKS_KEY = 'object_tracker_read_marks'
const TRACKER_CACHED_COMMITS_KEY = 'object_tracker_cached_commits'
const TRACKER_NOTIFIED_COMMITS_KEY = 'object_tracker_notified_commits'
const MAX_NOTIFIED_COMMITS = 300

/** id объекта в редакторе — числовая строка. */
export const isValidObjectId = (value: string): boolean => /^\d{1,20}$/.test(value.trim())

/** Приводит id к каноническому виду: без пробелов и ведущих нулей не трогаем. */
export const normalizeObjectId = (value: string): string => value.trim()

/** Убирает дубли и превышение лимита, сохраняя порядок добавления. */
export const sanitizeTrackedObjects = (objects: readonly TrackedObject[]): TrackedObject[] => {
  const seen = new Set<string>()
  const result: TrackedObject[] = []

  for (const object of objects) {
    const id = normalizeObjectId(object?.id ?? '')
    if (!isValidObjectId(id) || seen.has(id)) {
      continue
    }
    seen.add(id)
    const categoryId =
      typeof object.categoryId === 'string' && object.categoryId ? object.categoryId : undefined
    result.push({
      id,
      title: typeof object.title === 'string' ? object.title : '',
      categoryId,
      addedAt: typeof object.addedAt === 'number' ? object.addedAt : Date.now(),
    })
    if (result.length >= MAX_TRACKED_OBJECTS) {
      break
    }
  }

  return result
}

const readBoolean = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback

const parseObjects = (value: unknown): TrackedObject[] => {
  if (!Array.isArray(value)) {
    return []
  }
  return sanitizeTrackedObjects(
    value.filter((item): item is TrackedObject => Boolean(item) && typeof item === 'object'),
  )
}

/**
 * Читает синхронизируемые настройки наблюдения.
 *
 * Пока настройки нет в хранилище, наблюдение считается включённым: функция
 * должна работать из коробки. Явно сохранённое `false` уважается.
 */
export const getTrackerSettings = async (): Promise<TrackerSettings> => {
  const stored = await browser.storage.sync.get([TRACKER_ENABLED_KEY, TRACKER_OBJECTS_KEY])

  return {
    enabled: readBoolean(stored[TRACKER_ENABLED_KEY], true),
    objects: parseObjects(stored[TRACKER_OBJECTS_KEY]),
  }
}

export const setTrackerEnabled = async (enabled: boolean): Promise<void> => {
  await browser.storage.sync.set({ [TRACKER_ENABLED_KEY]: enabled })
}

export const setTrackedObjects = async (objects: readonly TrackedObject[]): Promise<void> => {
  await browser.storage.sync.set({ [TRACKER_OBJECTS_KEY]: sanitizeTrackedObjects(objects) })
}

/** Настройки уведомлений и интервала опроса. */
export const getTrackerNotificationSettings = async (): Promise<TrackerNotificationSettings> => {
  const stored = await browser.storage.sync.get(TRACKER_NOTIFICATION_SETTINGS_KEY)
  return normalizeTrackerNotificationSettings(stored[TRACKER_NOTIFICATION_SETTINGS_KEY])
}

export const setTrackerNotificationSettings = async (
  settings: TrackerNotificationSettings,
): Promise<void> => {
  await browser.storage.sync.set({
    [TRACKER_NOTIFICATION_SETTINGS_KEY]: normalizeTrackerNotificationSettings(settings),
  })
}

/** Читает локальное состояние устройства: отметки прочтения и кэш истории. */
export const getTrackerLocalState = async (): Promise<TrackerLocalState> => {
  const stored = await browser.storage.local.get([
    TRACKER_READ_MARKS_KEY,
    TRACKER_CACHED_COMMITS_KEY,
  ])

  const rawMarks = stored[TRACKER_READ_MARKS_KEY]
  const readMarks: Record<string, string> = {}
  if (rawMarks && typeof rawMarks === 'object') {
    for (const [key, value] of Object.entries(rawMarks as Record<string, unknown>)) {
      if (typeof value === 'string') {
        readMarks[key] = value
      }
    }
  }

  const rawCache = stored[TRACKER_CACHED_COMMITS_KEY]
  const cachedCommits: Record<string, ObjectCommit[]> = {}
  if (rawCache && typeof rawCache === 'object') {
    for (const [key, value] of Object.entries(rawCache as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        cachedCommits[key] = value as ObjectCommit[]
      }
    }
  }

  return { readMarks, cachedCommits }
}

export const setReadMarks = async (marks: Record<string, string>): Promise<void> => {
  await browser.storage.local.set({ [TRACKER_READ_MARKS_KEY]: marks })
}

export const setCachedCommits = async (cache: Record<string, ObjectCommit[]>): Promise<void> => {
  await browser.storage.local.set({ [TRACKER_CACHED_COMMITS_KEY]: cache })
}

/** Ключи уже показанных уведомлений: не дают повторному опросу их дублировать. */
export const getNotifiedCommitIds = async (): Promise<string[]> => {
  const stored = await browser.storage.local.get(TRACKER_NOTIFIED_COMMITS_KEY)
  const raw = stored[TRACKER_NOTIFIED_COMMITS_KEY]
  if (!Array.isArray(raw)) return []
  return raw.filter((item): item is string => typeof item === 'string').slice(-MAX_NOTIFIED_COMMITS)
}

export const setNotifiedCommitIds = async (keys: readonly string[]): Promise<void> => {
  await browser.storage.local.set({
    [TRACKER_NOTIFIED_COMMITS_KEY]: keys.slice(-MAX_NOTIFIED_COMMITS),
  })
}

/** Удаляет локальные данные объекта при снятии с наблюдения. */
export const forgetObjectLocalState = async (objectId: string): Promise<void> => {
  const state = await getTrackerLocalState()

  const readMarks = { ...state.readMarks }
  delete readMarks[objectId]

  const cachedCommits = { ...state.cachedCommits }
  delete cachedCommits[objectId]

  const notified = await getNotifiedCommitIds()
  const prefix = `${objectId}:`

  await browser.storage.local.set({
    [TRACKER_READ_MARKS_KEY]: readMarks,
    [TRACKER_CACHED_COMMITS_KEY]: cachedCommits,
    [TRACKER_NOTIFIED_COMMITS_KEY]: notified.filter((key) => !key.startsWith(prefix)),
  })
}
