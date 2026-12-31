import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import {
  buildTrackerNotificationContent,
  handleNotifyTrackerCommits,
  handleSetTrackerBadge,
  handleTrackerNotificationClicked,
  setExtensionBadge,
  showTrackerNotifications,
} from '@/lib/background/tracker_notifications_service'
import {
  OPEN_TRACKER_PANEL_ACTION,
  TRACKER_NOTIFICATION_ID_PREFIX,
} from '@/lib/object_tracker/protocol'
import { resetBrowserMocks } from '../../setup/browser_mock'

const payload = {
  key: '1:c1',
  objectId: '1',
  objectTitle: 'Хутор',
  commitId: 'c1',
  action: 'object-modified' as const,
  authorName: 'Антон',
  summary: 'изменена геометрия',
}

describe('background: уведомления наблюдения', () => {
  it('ставит и сбрасывает бейдж на иконке расширения', async () => {
    const action = (
      browser as unknown as {
        action?: {
          setBadgeText?: (details: { text: string }) => Promise<void>
          setBadgeBackgroundColor?: (details: { color: string }) => Promise<void>
          setBadgeTextColor?: (details: { color: string }) => Promise<void>
        }
      }
    ).action
    if (!action?.setBadgeText) return
    const setBadgeText = vi.spyOn(action, 'setBadgeText').mockResolvedValue(undefined)
    const setBadgeBackgroundColor = vi
      .spyOn(action, 'setBadgeBackgroundColor')
      .mockResolvedValue(undefined)
    const setBadgeTextColor = vi.spyOn(action, 'setBadgeTextColor').mockResolvedValue(undefined)

    await setExtensionBadge(5)
    await setExtensionBadge(0)

    expect(setBadgeText).toHaveBeenNthCalledWith(1, { text: '5' })
    expect(setBadgeText).toHaveBeenNthCalledWith(2, { text: '' })
    expect(setBadgeBackgroundColor).toHaveBeenCalledWith({ color: '#ffdb4d' })
    expect(setBadgeTextColor).toHaveBeenCalledWith({ color: '#000000' })
    vi.restoreAllMocks()
  })

  it('собирает локализованный заголовок и текст уведомления', () => {
    expect(buildTrackerNotificationContent(payload, 'ru')).toEqual({
      title: 'Изменения: Хутор',
      message: 'Объект изменён · Антон: изменена геометрия',
    })
    expect(
      buildTrackerNotificationContent({ ...payload, authorName: null, summary: '' }, 'en'),
    ).toEqual({
      title: 'Changes: Хутор',
      message: 'Object modified · unknown author',
    })
  })

  it('создаёт уведомления с детерминированным id и не падает при отказе', async () => {
    const create = vi.fn(async () => 'id')
    const result = await showTrackerNotifications({
      payloads: [payload, { ...payload, key: '2:c2', objectId: '2', commitId: 'c2' }],
      locale: 'ru',
      deps: {
        notifications: { create },
        hasPermission: async () => true,
        iconUrl: () => 'icon-url',
      },
    })

    expect(result).toEqual({ ok: true, shown: 2 })
    expect(create).toHaveBeenNthCalledWith(
      1,
      `${TRACKER_NOTIFICATION_ID_PREFIX}1-c1`,
      expect.objectContaining({
        type: 'basic',
        iconUrl: 'icon-url',
        title: 'Изменения: Хутор',
      }),
    )
  })

  it('не шлёт уведомления без разрешения и без API', async () => {
    const create = vi.fn()
    const denied = await showTrackerNotifications({
      payloads: [payload],
      locale: 'ru',
      deps: {
        notifications: { create },
        hasPermission: async () => false,
      },
    })
    const unavailable = await showTrackerNotifications({
      payloads: [payload],
      locale: 'ru',
      deps: {
        notifications: null,
        hasPermission: async () => true,
      },
    })

    expect(denied).toEqual({ ok: false, shown: 0, reason: 'NO_PERMISSION' })
    expect(unavailable).toEqual({ ok: false, shown: 0, reason: 'UNAVAILABLE' })
    expect(create).not.toHaveBeenCalled()
  })

  it('отклоняет сообщения не от контент-скрипта карты', () => {
    const setBadgeResponse = vi.fn()
    const notifyResponse = vi.fn()

    handleSetTrackerBadge({ count: 2 }, { tab: { url: 'https://example.com/' } }, setBadgeResponse)
    handleNotifyTrackerCommits(
      { commits: [payload] },
      { tab: { url: 'https://example.com/' } },
      notifyResponse,
    )

    expect(setBadgeResponse).toHaveBeenCalledWith({ ok: false })
    expect(notifyResponse).toHaveBeenCalledWith({ ok: false, shown: 0 })
  })

  describe('открытие «Моих объектов» по уведомлению', () => {
    beforeEach(async () => {
      await resetBrowserMocks()
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('фокусирует вкладку карты и просит открыть панель наблюдения', async () => {
      const query = vi
        .spyOn(browser.tabs, 'query')
        .mockResolvedValue([
          { id: 7, windowId: 2, url: 'https://n.maps.yandex.ru/#!/?z=14' },
        ] as never)
      const update = vi.spyOn(browser.tabs, 'update').mockResolvedValue({} as never)
      const windowUpdate = vi.spyOn(browser.windows, 'update').mockResolvedValue({} as never)
      const sendMessage = vi
        .spyOn(browser.tabs, 'sendMessage')
        .mockResolvedValue(undefined as never)
      const clear = vi.spyOn(browser.notifications, 'clear').mockResolvedValue(true as never)

      await handleTrackerNotificationClicked(`${TRACKER_NOTIFICATION_ID_PREFIX}1-c1`)

      expect(query).toHaveBeenCalled()
      expect(update).toHaveBeenCalledWith(7, { active: true })
      expect(windowUpdate).toHaveBeenCalledWith(2, { focused: true })
      expect(sendMessage).toHaveBeenCalledWith(7, { action: OPEN_TRACKER_PANEL_ACTION })
      expect(clear).toHaveBeenCalledWith(`${TRACKER_NOTIFICATION_ID_PREFIX}1-c1`)
    })

    it('игнорирует чужие уведомления', async () => {
      const query = vi.spyOn(browser.tabs, 'query').mockResolvedValue([] as never)
      await handleTrackerNotificationClicked('other-notification')
      expect(query).not.toHaveBeenCalled()
    })
  })
})
