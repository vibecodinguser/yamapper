import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureYandexAuth, renewStoredAuthIfDue, resetRenewBackoff } from '@/lib/yandex/auth'
import { saveAuth } from '@/lib/yandex/storage'

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = 1_800_000_000_000

/**
 * Молчаливый OAuth подменяется заглушкой: живой `verifyDiskAccess` ушёл бы в
 * сеть, а тесту нужен контроль над тем, когда окно «занято».
 */
const mocks = vi.hoisted(() => ({ launchYandexAuth: vi.fn() }))

vi.mock('@/lib/yandex/auth_flow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/yandex/auth_flow')>()
  return { ...actual, launchYandexAuth: mocks.launchYandexAuth }
})

const freshAuth = {
  token: 'fresh-token',
  user: { id: '1', login: 'testuser' },
  expiry: { expiresAt: NOW + 365 * DAY_MS, ttlMs: 365 * DAY_MS },
}

const saveDueAuth = (): Promise<void> =>
  saveAuth({
    token: 'stored-token',
    user: { id: '1', login: 'testuser' },
    expiry: { expiresAt: NOW + 2 * DAY_MS, ttlMs: 365 * DAY_MS },
  })

describe('одно окно OAuth за раз', () => {
  beforeEach(() => {
    mocks.launchYandexAuth.mockReset()
    mocks.launchYandexAuth.mockResolvedValue(freshAuth)
    resetRenewBackoff()
  })

  it('явный вход не падает, если продление уже занимает окно', async () => {
    // Продление «висит» в окне, пока не отпустят: имитируем медленный ответ.
    let releaseQuiet: () => void = () => {}
    const quietDone = new Promise<void>((resolve) => {
      releaseQuiet = resolve
    })
    mocks.launchYandexAuth.mockImplementationOnce(async () => {
      await quietDone
      return freshAuth
    })

    await saveDueAuth()
    const renewal = renewStoredAuthIfDue({ now: () => NOW })
    // Даём продлению занять окно, затем запускаем интерактивный вход.
    await new Promise((resolve) => setTimeout(resolve, 10))
    const interactive = ensureYandexAuth({ interactive: true })
    releaseQuiet()

    const [, auth] = await Promise.all([renewal, interactive])

    // Продление обновило токен молча, и вход не понадобился: окно открывалось
    // только один раз — второе упёрлось бы в «Only one web auth flow».
    expect(auth?.token).toBe('fresh-token')
    expect(mocks.launchYandexAuth).toHaveBeenCalledTimes(1)
  })

  it('продление, у которого окно уже занято, тихо уступает', async () => {
    // Окно занято «навсегда»: продление обязано не бросать исключение.
    mocks.launchYandexAuth.mockImplementationOnce(() => new Promise<never>(() => {}))

    await saveDueAuth()
    const auth = await ensureYandexAuth({ interactive: false })

    // Токен на месте: ожидание закончилось без ошибки, продление отложено.
    expect(auth).not.toBeNull()
    expect(auth?.token).toBe('stored-token')
  })
})
