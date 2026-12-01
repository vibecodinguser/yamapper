import { beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { YANDEX_PERMISSION_REQUEST } from '@/lib/manifest/yandex_optional_hosts'
import { renewStoredAuthIfDue, resetRenewBackoff } from '@/lib/yandex/auth'
import { getStoredAuth, saveAuth } from '@/lib/yandex/storage'
import { permissionsMock } from '@/tests/setup/browser_mock'

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000

/**
 * Молчаливый OAuth подменяется заглушкой: живой `verifyDiskAccess` ушёл бы в
 * сеть. Состояние намерений — `hoisted`, потому что `vi.mock` поднимается
 * выше импортов модуля.
 */
const mocks = vi.hoisted(() => ({ launchYandexAuth: vi.fn() }))

vi.mock('@/lib/yandex/auth_flow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/yandex/auth_flow')>()
  return { ...actual, launchYandexAuth: mocks.launchYandexAuth }
})

/** Токен, которому осталось два дня: порог продления давно пройден. */
const saveDueAuth = (): Promise<void> =>
  saveAuth({
    token: 'stored-token',
    user: { id: '1', login: 'testuser' },
    expiry: { expiresAt: NOW + 2 * DAY_MS, ttlMs: 365 * DAY_MS },
  })

const freshAuth = {
  token: 'fresh-token',
  user: { id: '1', login: 'testuser' },
  expiry: { expiresAt: NOW + 365 * DAY_MS, ttlMs: 365 * DAY_MS },
}

describe('renewStoredAuthIfDue', () => {
  beforeEach(() => {
    mocks.launchYandexAuth.mockReset()
    mocks.launchYandexAuth.mockResolvedValue(freshAuth)
    resetRenewBackoff()
  })

  it('продлевает токен, которому осталось меньше недели', async () => {
    await saveDueAuth()

    await renewStoredAuthIfDue({ now: () => NOW })

    expect(mocks.launchYandexAuth).toHaveBeenCalledTimes(1)
    expect(mocks.launchYandexAuth).toHaveBeenCalledWith({ interactive: false })
    expect((await getStoredAuth())?.token).toBe('fresh-token')
  })

  it('не продлевает, пока до истечения далеко', async () => {
    await saveAuth({
      token: 'stored-token',
      user: { id: '1', login: 'testuser' },
      expiry: { expiresAt: NOW + 300 * DAY_MS, ttlMs: 365 * DAY_MS },
    })

    await renewStoredAuthIfDue({ now: () => NOW })

    expect(mocks.launchYandexAuth).not.toHaveBeenCalled()
  })

  it('молчит без разрешений Яндекса', async () => {
    await saveDueAuth()
    permissionsMock.revoke(...YANDEX_PERMISSION_REQUEST.origins)

    await renewStoredAuthIfDue({ now: () => NOW })

    expect(mocks.launchYandexAuth).not.toHaveBeenCalled()
  })

  it('молчит после явного выхода', async () => {
    await saveDueAuth()
    await browser.storage.local.set({ yandex_explicit_logout: true })

    await renewStoredAuthIfDue({ now: () => NOW })

    expect(mocks.launchYandexAuth).not.toHaveBeenCalled()
  })

  it('оставляет токен без сохранённой даты на реактивном пути', async () => {
    await saveAuth({ token: 'stored-token', user: { id: '1', login: 'testuser' } })

    await renewStoredAuthIfDue({ now: () => NOW })

    expect(mocks.launchYandexAuth).not.toHaveBeenCalled()
  })

  it('в лог попадает дата, которую функция прочитала из хранилища', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    await saveAuth({
      token: 'stored-token',
      user: { id: '1', login: 'testuser' },
      expiry: { expiresAt: NOW + 300 * DAY_MS, ttlMs: 365 * DAY_MS },
    })

    await renewStoredAuthIfDue({ now: () => NOW })

    // Ручной прогон сверяет эту строку с тем, что видит в `storage.local`:
    // без даты «до истечения 338 дн.» не отличить от чужой записи.
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining(new Date(NOW + 300 * DAY_MS).toISOString()),
    )
    info.mockRestore()
  })
})
