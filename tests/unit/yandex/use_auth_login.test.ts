// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { useAuth } from '@/hooks/useAuth'
import { YANDEX_PERMISSION_REQUEST } from '@/lib/manifest/yandex_optional_hosts'
import { permissionsMock } from '@/tests/setup/browser_mock'

const flushEffects = async (): Promise<void> => {
  await act(async () => {
    await Promise.resolve()
  })
}

const mockSendMessage = () => vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue(undefined)

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useAuth: вход просит разрешения Яндекса', () => {
  it('спрашивает доступ перед login, если разрешений ещё нет', async () => {
    permissionsMock.revoke(...YANDEX_PERMISSION_REQUEST.origins)
    const sendMessage = mockSendMessage()
    const { result } = renderHook(() => useAuth())
    await flushEffects()
    sendMessage.mockClear()

    await act(async () => {
      await result.current.handleLogin()
    })

    expect(permissionsMock.request).toHaveBeenCalledWith(YANDEX_PERMISSION_REQUEST)
    expect(sendMessage).toHaveBeenCalledWith({ action: 'login' })
  })

  it('не запускает login, если пользователь отклонил доступ', async () => {
    permissionsMock.revoke(...YANDEX_PERMISSION_REQUEST.origins)
    permissionsMock.denyNextRequest()
    const sendMessage = mockSendMessage()
    const { result } = renderHook(() => useAuth())
    await flushEffects()
    sendMessage.mockClear()

    await act(async () => {
      await result.current.handleLogin()
    })

    expect(permissionsMock.request).toHaveBeenCalledWith(YANDEX_PERMISSION_REQUEST)
    expect(sendMessage).not.toHaveBeenCalledWith({ action: 'login' })
  })
})
