import { describe, expect, it } from 'vitest'
import {
  buildTrackerNotificationPayloads,
  DEFAULT_TRACKER_NOTIFICATION_SETTINGS,
  isNotificationActionAllowed,
  isQuietHoursActive,
  normalizeTrackerNotificationSettings,
  selectNotificationsToSend,
  type TrackerNotificationSettings,
} from '@/lib/object_tracker/notifications'
import type { ObjectCommit, TrackedObject } from '@/lib/object_tracker/types'

const commit = (overrides: Partial<ObjectCommit> = {}): ObjectCommit => ({
  id: 'c1',
  objectId: '1',
  date: '2026-12-26T12:00:00+03:00',
  action: 'object-modified',
  approveStatus: 'published',
  state: 'approved',
  primary: true,
  author: { publicId: 'u1', displayName: 'Антон' },
  summary: 'изменена геометрия',
  ...overrides,
})

const settings = (
  overrides: Partial<TrackerNotificationSettings> = {},
): TrackerNotificationSettings => ({
  ...DEFAULT_TRACKER_NOTIFICATION_SETTINGS,
  enabled: true,
  ...overrides,
})

describe('object_tracker: настройки уведомлений', () => {
  it('по умолчанию выключены, все действия включены, опрос раз в 3 часа', () => {
    const normalized = normalizeTrackerNotificationSettings(undefined)
    expect(normalized).toEqual({
      enabled: false,
      actions: { created: true, modified: true, deleted: true },
      pollIntervalMinutes: 180,
      quietHours: { enabled: false, start: '23:00', end: '08:00' },
    })
  })

  it('переживает мусор и нормализует интервал и время тихих часов', () => {
    const normalized = normalizeTrackerNotificationSettings({
      enabled: 'yes',
      actions: { created: false, modified: 'x' },
      pollIntervalMinutes: 500,
      quietHours: { enabled: true, start: '99:00', end: '07:30' },
    })
    expect(normalized.enabled).toBe(false)
    expect(normalized.actions).toEqual({ created: false, modified: true, deleted: true })
    expect(normalized.pollIntervalMinutes).toBe(500)
    expect(normalized.quietHours).toEqual({ enabled: true, start: '23:00', end: '07:30' })
    expect(
      normalizeTrackerNotificationSettings({ pollIntervalMinutes: 0 }).pollIntervalMinutes,
    ).toBe(1)
  })
})

describe('object_tracker: фильтры и тихие часы', () => {
  it('сопоставляет только создание, изменение и удаление с фильтрами', () => {
    const current = settings({ actions: { created: true, modified: false, deleted: true } })
    expect(isNotificationActionAllowed('object-created', current)).toBe(true)
    expect(isNotificationActionAllowed('object-modified', current)).toBe(false)
    expect(isNotificationActionAllowed('object-deleted', current)).toBe(true)
    expect(isNotificationActionAllowed('service', current)).toBe(false)
    expect(isNotificationActionAllowed('import', current)).toBe(false)
  })

  it('поддерживает тихие часы через полночь', () => {
    const quiet = { enabled: true, start: '23:00', end: '08:00' }
    expect(isQuietHoursActive(quiet, new Date(2026, 11, 26, 22, 59))).toBe(false)
    expect(isQuietHoursActive(quiet, new Date(2026, 11, 26, 23, 0))).toBe(true)
    expect(isQuietHoursActive(quiet, new Date(2026, 11, 27, 7, 59))).toBe(true)
    expect(isQuietHoursActive(quiet, new Date(2026, 11, 27, 8, 0))).toBe(false)
  })

  it('поддерживает дневной диапазон тихих часов и выключенный флаг', () => {
    const quiet = { enabled: true, start: '13:00', end: '14:00' }
    expect(isQuietHoursActive(quiet, new Date(2026, 11, 26, 13, 30))).toBe(true)
    expect(isQuietHoursActive(quiet, new Date(2026, 11, 26, 14, 0))).toBe(false)
    expect(isQuietHoursActive({ ...quiet, enabled: false }, new Date(2026, 11, 26, 13, 30))).toBe(
      false,
    )
    expect(isQuietHoursActive({ enabled: true, start: '10:00', end: '10:00' }, new Date())).toBe(
      false,
    )
  })
})

describe('object_tracker: payload и отправка уведомлений', () => {
  const objects: TrackedObject[] = [
    { id: '1', title: 'Хутор', addedAt: 0 },
    { id: '2', title: '2', addedAt: 0 },
  ]

  it('собирает payload с названием, автором и ключом дедупликации', () => {
    const payloads = buildTrackerNotificationPayloads(
      [commit(), commit({ id: 'c2', objectId: '2', author: null })],
      objects,
    )
    expect(payloads).toEqual([
      {
        key: '1:c1',
        objectId: '1',
        objectTitle: 'Хутор',
        commitId: 'c1',
        action: 'object-modified',
        authorName: 'Антон',
        summary: 'изменена геометрия',
      },
      expect.objectContaining({
        key: '2:c2',
        objectTitle: 'Объект 2',
        authorName: null,
      }),
    ])
  })

  it('не отправляет выключенные, тихие и уже отправленные уведомления', () => {
    const payloads = buildTrackerNotificationPayloads([commit()], objects)
    expect(
      selectNotificationsToSend({
        payloads,
        settings: settings({ enabled: false }),
        notifiedKeys: new Set(),
      }),
    ).toEqual([])
    expect(
      selectNotificationsToSend({
        payloads,
        settings: settings({
          quietHours: { enabled: true, start: '11:00', end: '13:00' },
        }),
        notifiedKeys: new Set(),
        now: new Date(2026, 11, 26, 12, 0),
      }),
    ).toEqual([])
    expect(
      selectNotificationsToSend({
        payloads,
        settings: settings(),
        notifiedKeys: new Set(['1:c1']),
      }),
    ).toEqual([])
    expect(
      selectNotificationsToSend({
        payloads,
        settings: settings(),
        notifiedKeys: new Set(),
      }),
    ).toEqual(payloads)
  })
})
