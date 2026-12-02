import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { buildAuthPayload, ensureYandexAuth, resetRenewBackoff } from '@/lib/yandex/auth'
import { STORAGE_TOKEN_EXPIRY_KEY } from '@/lib/yandex/constants'
import { getStoredAuth, saveAuth } from '@/lib/yandex/storage'

/**
 * Ручной прогон ADR 0027 подменяет срок в `storage.local`, кладя туда прошлую
 * дату. Панель сразу просит `getAuth`, и `refreshStoredUserProfile` записывал
 * обратно срок, прочитанный до подмены, — подмена не доживала до
 * `renewStoredAuthIfDue`, и молчаливое продление не запускалось.
 *
 * Здесь проверяется поведение хранилища: запись профиля не воскрешает срок,
 * изменившийся с момента чтения.
 */

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000
const USER = { id: '1', login: 'testuser' }

const mocks = vi.hoisted(() => ({
  launchYandexAuth: vi.fn(),
  fetchYandexUser: vi.fn(),
  verifyDiskAccess: vi.fn(),
}))

vi.mock('@/lib/yandex/auth_flow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/yandex/auth_flow')>()
  return { ...actual, launchYandexAuth: mocks.launchYandexAuth }
})

vi.mock('@/lib/yandex/auth_client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/yandex/auth_client')>()
  return {
    ...actual,
    fetchYandexUser: mocks.fetchYandexUser,
    verifyDiskAccess: mocks.verifyDiskAccess,
  }
})

const farExpiry = { expiresAt: NOW + 300 * DAY_MS, ttlMs: 365 * DAY_MS }
const pastExpiry = { expiresAt: NOW - 1000, ttlMs: 365 * DAY_MS }

describe('обновление профиля не возвращает старый срок', () => {
  beforeEach(() => {
    mocks.launchYandexAuth.mockReset()
    mocks.fetchYandexUser.mockReset()
    mocks.fetchYandexUser.mockResolvedValue({ ...USER, displayName: 'Свежее имя' })
    // Сохранённый токен считается живым, иначе `ensureYandexAuth` чистит вход.
    mocks.verifyDiskAccess.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('подмена срока переживает getAuth: хранит прошедшую дату', async () => {
    await saveAuth({ token: 'stored-token', user: USER, expiry: farExpiry })
    const read = await getStoredAuth()
    if (!read) throw new Error('ожидалось сохранение входа')

    // Пока профиль перезапрашивается, срок в хранилище подменили.
    mocks.fetchYandexUser.mockImplementation(async () => {
      await browser.storage.local.set({ [STORAGE_TOKEN_EXPIRY_KEY]: pastExpiry })
      return { ...USER, displayName: 'Свежее имя' }
    })

    await buildAuthPayload(read)

    expect((await getStoredAuth())?.expiry).toEqual(pastExpiry)
  })

  it('профиль всё равно обновляется', async () => {
    await saveAuth({ token: 'stored-token', user: USER, expiry: farExpiry })
    const read = await getStoredAuth()

    const payload = await buildAuthPayload(read)

    expect(payload.user?.displayName).toBe('Свежее имя')
    expect((await getStoredAuth())?.expiry).toEqual(farExpiry)
  })

  it('ensureYandexAuth не воскрешает подменённый срок', async () => {
    await saveAuth({ token: 'stored-token', user: USER, expiry: farExpiry })
    const read = await getStoredAuth()
    if (!read) throw new Error('ожидалось сохранение входа')

    mocks.fetchYandexUser.mockImplementation(async () => {
      await browser.storage.local.set({ [STORAGE_TOKEN_EXPIRY_KEY]: pastExpiry })
      return { ...USER, displayName: 'Свежее имя' }
    })

    await ensureYandexAuth({ interactive: false })

    expect((await getStoredAuth())?.expiry).toEqual(pastExpiry)
  })
})

describe('продление читает срок из хранилища', () => {
  beforeEach(() => {
    mocks.launchYandexAuth.mockReset()
    mocks.launchYandexAuth.mockResolvedValue({
      token: 'fresh-token',
      user: USER,
      expiry: { expiresAt: NOW + 365 * DAY_MS, ttlMs: 365 * DAY_MS },
    })
    resetRenewBackoff()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('заменённый вручную срок проходит до молчаливого OAuth', async () => {
    await saveAuth({ token: 'stored-token', user: USER, expiry: farExpiry })

    // Срок подменили вручную, пока вход читался.
    await browser.storage.local.set({ [STORAGE_TOKEN_EXPIRY_KEY]: pastExpiry })

    // Проверка срока сравнивает дату с текущим временем: без подмены часов
    // `NOW` — это прошлый год, и «прошедший» срок снова выглядит будущим.
    vi.spyOn(Date, 'now').mockReturnValue(NOW)
    const auth = await ensureYandexAuth({ interactive: false })
    vi.restoreAllMocks()

    expect(mocks.launchYandexAuth).toHaveBeenCalledWith({ interactive: false })
    expect(auth?.token).toBe('fresh-token')
  })
})
