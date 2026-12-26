// @vitest-environment happy-dom

import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import { useObjectTrackerNotifications } from '@/hooks/useObjectTrackerNotifications'
import { getTrackerNotificationSettings } from '@/lib/object_tracker/storage'
import { permissionsMock, resetBrowserMocks } from '../../setup/browser_mock'

beforeEach(async () => {
  await resetBrowserMocks()
  await browser.storage.sync.clear()
})

describe('useObjectTrackerNotifications', () => {
  it('по умолчанию выключены и при включении запрашивают разрешение', async () => {
    const { result } = renderHook(() => useObjectTrackerNotifications())
    await waitFor(() => expect(result.current.isLoaded).toBe(true))
    expect(result.current.settings.enabled).toBe(false)

    await act(async () => {
      await result.current.setEnabled(true)
    })

    expect(permissionsMock.request).toHaveBeenCalledWith({ permissions: ['notifications'] })
    expect(result.current.settings.enabled).toBe(true)
    expect(result.current.permissionDenied).toBe(false)
    expect((await getTrackerNotificationSettings()).enabled).toBe(true)
  })

  it('при отказе в разрешении оставляет уведомления выключенными', async () => {
    permissionsMock.denyNextRequest()
    const { result } = renderHook(() => useObjectTrackerNotifications())
    await waitFor(() => expect(result.current.isLoaded).toBe(true))

    await act(async () => {
      await result.current.setEnabled(true)
    })

    expect(result.current.settings.enabled).toBe(false)
    expect(result.current.permissionDenied).toBe(true)
    expect((await getTrackerNotificationSettings()).enabled).toBe(false)
  })

  it('сохраняет фильтр действий и интервал опроса', async () => {
    const { result } = renderHook(() => useObjectTrackerNotifications())
    await waitFor(() => expect(result.current.isLoaded).toBe(true))

    await act(async () => {
      await result.current.setAction('deleted', false)
      await result.current.setPollInterval(30)
    })

    const saved = await getTrackerNotificationSettings()
    expect(saved.actions.deleted).toBe(false)
    expect(saved.pollIntervalMinutes).toBe(30)
  })
})
