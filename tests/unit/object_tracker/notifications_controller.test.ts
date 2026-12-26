// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { parseBatchResponse } from '@/lib/object_tracker/batch_api'
import {
  DEFAULT_TRACKER_NOTIFICATION_SETTINGS,
  type TrackerNotificationSettings,
} from '@/lib/object_tracker/notifications'
import {
  TRACKER_NOTIFY_COMMITS_ACTION,
  TRACKER_SET_BADGE_ACTION,
} from '@/lib/object_tracker/protocol'
import {
  getNotifiedCommitIds,
  setReadMarks,
  setTrackedObjects,
  setTrackerEnabled,
  setTrackerNotificationSettings,
} from '@/lib/object_tracker/storage'
import { ObjectTrackerController } from '@/lib/object_tracker/tracker_controller'
import { TRACKER_TAB_ID } from '@/lib/object_tracker/ui/dom'
import { resetBrowserMocks } from '../../setup/browser_mock'

const buildSidebar = (): void => {
  document.body.innerHTML = `
    <div class="nk-size-observer">
      <div class="nk-sidebar-header-view nk-section nk-section_level_1">Уведомления</div>
      <div class="nk-tabs-bar nk-section nk-section_level_1">
        <div class="nk-tabs-bar__tabs">
          <div class="nk-tabs-bar__tab nk-tabs-bar__tab_selected">Мои правки</div>
        </div>
      </div>
      <div class="nk-section nk-section_level_1">нативный контент</div>
    </div>
  `
}

const commit = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  date: '2026-12-26T12:00:00+03:00',
  action: 'object-modified',
  primary: true,
  primaryObjectId: '1',
  approveStatus: 'published',
  state: 'approved',
  user: { publicId: 'u1', displayName: 'Антон' },
  editNotes: { modified: { geometry: {} } },
  ...overrides,
})

const response = (commits: unknown[]) =>
  parseBatchResponse(
    JSON.stringify({
      data: [
        {
          data: {
            commits,
            pager: { totalCount: commits.length, perPage: 20, page: 1 },
          },
        },
      ],
    }),
  )

const notificationSettings = (
  overrides: Partial<TrackerNotificationSettings> = {},
): TrackerNotificationSettings => ({
  ...DEFAULT_TRACKER_NOTIFICATION_SETTINGS,
  enabled: true,
  ...overrides,
})

const notificationsFrom = (mock: ReturnType<typeof vi.fn>) =>
  mock.mock.calls
    .map((call) => call[0] as { action?: string; commits?: unknown[] })
    .filter((message) => message.action === TRACKER_NOTIFY_COMMITS_ACTION)

describe('object_tracker: уведомления и бейдж в фоне', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
    await browser.storage.sync.clear()
    await browser.storage.local.clear()
    buildSidebar()
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 26, 12, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const createController = (
    transport: ReturnType<typeof vi.fn>,
    sendMessage: ReturnType<typeof vi.fn>,
    now = () => new Date(2026, 11, 26, 12, 0),
  ) =>
    new ObjectTrackerController({
      transport,
      getToken: () => 'token',
      sendMessage,
      now,
    })

  it('шлёт уведомление и бейдж о новом коммите и не дублирует его при повторе', async () => {
    await setTrackerEnabled(true)
    await setTrackedObjects([{ id: '1', title: 'Хутор', categoryId: 'ad', addedAt: 0 }])
    await setReadMarks({ '1': '10' })
    await setTrackerNotificationSettings(notificationSettings())

    const transport = vi.fn(async () => response([commit('12'), commit('11'), commit('10')]))
    const sendMessage = vi.fn(async () => undefined)
    const controller = createController(transport, sendMessage)
    await controller.start()

    expect(notificationsFrom(sendMessage)).toHaveLength(1)
    expect(notificationsFrom(sendMessage)[0]?.commits).toEqual([
      expect.objectContaining({ objectId: '1', commitId: '12', objectTitle: 'Хутор' }),
      expect.objectContaining({ objectId: '1', commitId: '11' }),
    ])
    expect(sendMessage).toHaveBeenCalledWith({
      action: TRACKER_SET_BADGE_ACTION,
      count: 2,
    })
    expect(await getNotifiedCommitIds()).toEqual(['1:12', '1:11'])

    await controller.refresh()
    expect(notificationsFrom(sendMessage)).toHaveLength(1)
    controller.stop()
  })

  it('учитывает фильтр действий и тихие часы, но всё равно обновляет бейдж', async () => {
    await setTrackerEnabled(true)
    await setTrackedObjects([{ id: '1', title: 'Хутор', categoryId: 'ad', addedAt: 0 }])
    await setReadMarks({ '1': '10' })
    await setTrackerNotificationSettings(
      notificationSettings({
        actions: { created: true, modified: false, deleted: true },
      }),
    )

    const transport = vi.fn(async () => response([commit('12')]))
    const sendMessage = vi.fn(async () => undefined)
    const controller = createController(transport, sendMessage)
    await controller.start()

    expect(notificationsFrom(sendMessage)).toHaveLength(0)
    expect(sendMessage).toHaveBeenCalledWith({
      action: TRACKER_SET_BADGE_ACTION,
      count: 1,
    })
    controller.stop()
  })

  it('молчит в тихие часы', async () => {
    await setTrackerEnabled(true)
    await setTrackedObjects([{ id: '1', title: 'Хутор', categoryId: 'ad', addedAt: 0 }])
    await setReadMarks({ '1': '10' })
    await setTrackerNotificationSettings(
      notificationSettings({
        quietHours: { enabled: true, start: '11:00', end: '13:00' },
      }),
    )
    const sendMessage = vi.fn(async () => undefined)
    const controller = createController(
      vi.fn(async () => response([commit('12')])),
      sendMessage,
      () => new Date(2026, 11, 26, 12, 0),
    )
    await controller.start()

    expect(notificationsFrom(sendMessage)).toHaveLength(0)
    expect(sendMessage).toHaveBeenCalledWith({
      action: TRACKER_SET_BADGE_ACTION,
      count: 1,
    })
    controller.stop()
  })

  it('продолжает работать, если фон отклонил уведомление или недоступен', async () => {
    await setTrackerEnabled(true)
    await setTrackedObjects([{ id: '1', title: 'Хутор', categoryId: 'ad', addedAt: 0 }])
    await setReadMarks({ '1': '10' })
    await setTrackerNotificationSettings(notificationSettings())
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    const sendMessage = vi.fn(async () => {
      throw new Error('no receiver')
    })
    const controller = createController(
      vi.fn(async () => response([commit('12')])),
      sendMessage,
    )
    await controller.start()

    expect(controller.getViewModel().newCommitIds.size).toBe(1)
    expect(await getNotifiedCommitIds()).toEqual(['1:12'])
    controller.stop()
  })

  it('перечитывает настройки опроса и открывает вкладку «Мои объекты»', async () => {
    await setTrackerEnabled(true)
    await setTrackedObjects([{ id: '1', title: 'Хутор', categoryId: 'ad', addedAt: 0 }])
    await setTrackerNotificationSettings(notificationSettings({ pollIntervalMinutes: 15 }))

    const transport = vi.fn(async () => response([commit('10')]))
    const sendMessage = vi.fn(async () => undefined)
    const controller = createController(transport, sendMessage)
    await controller.start()
    expect(transport).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(15 * 60 * 1000)
    expect(transport).toHaveBeenCalledTimes(2)

    controller.openTrackerPanel()
    expect(document.getElementById(TRACKER_TAB_ID)?.getAttribute('aria-selected')).toBe('true')
    controller.stop()
  })

  it('сбрасывает уведомления и бейдж при отметке всего прочитанным', async () => {
    await setTrackerEnabled(true)
    await setTrackedObjects([{ id: '1', title: 'Хутор', categoryId: 'ad', addedAt: 0 }])
    await setReadMarks({ '1': '10' })
    await setTrackerNotificationSettings(notificationSettings())
    const sendMessage = vi.fn(async () => undefined)
    const controller = createController(
      vi.fn(async () => response([commit('12')])),
      sendMessage,
    )
    await controller.start()

    await controller.markAllRead()

    expect(await getNotifiedCommitIds()).toEqual([])
    expect(sendMessage).toHaveBeenLastCalledWith({
      action: TRACKER_SET_BADGE_ACTION,
      count: 0,
    })
    controller.stop()
  })
})
