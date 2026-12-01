import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import {
  STORAGE_TOKEN_EXPIRY_KEY,
  STORAGE_TOKEN_KEY,
  STORAGE_USER_KEY,
} from '@/lib/yandex/constants'
import { getStoredAuth, saveAuth } from '@/lib/yandex/storage'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'

const USER = { id: '1', login: 'testuser' }
const EXPIRY = { expiresAt: 1_900_000_000_000, ttlMs: 365 * 24 * 60 * 60 * 1000 }

/** Кладёт в хранилище токен и пользователя, оставляя дату как есть. */
const storeAuthParts = async (expiry?: unknown): Promise<void> => {
  await browser.storage.local.set({
    [STORAGE_TOKEN_KEY]: 'stored-token',
    [STORAGE_USER_KEY]: USER,
    ...(expiry === undefined ? {} : { [STORAGE_TOKEN_EXPIRY_KEY]: expiry }),
  })
}

describe('хранение срока жизни токена', () => {
  beforeEach(resetBrowserMocks)

  it('читает сохранённую дату истечения', async () => {
    await storeAuthParts(EXPIRY)

    expect(await getStoredAuth()).toEqual({
      token: 'stored-token',
      user: USER,
      expiry: EXPIRY,
    })
  })

  it('без ключа срока считает срок неизвестным', async () => {
    await storeAuthParts()

    expect(await getStoredAuth()).toMatchObject({ expiry: null })
  })

  it('битую дату считает неизвестной, а не ошибкой входа', async () => {
    await storeAuthParts({ expiresAt: 'soon', ttlMs: 'long' })

    expect(await getStoredAuth()).toMatchObject({ expiry: null })
  })

  it('дату чужой формы тоже игнорирует', async () => {
    await storeAuthParts('2027-01-01')

    expect(await getStoredAuth()).toMatchObject({ expiry: null })
  })

  it('вход без срока убирает устаревшую дату', async () => {
    await saveAuth({ token: 'stored-token', user: USER, expiry: EXPIRY })
    await saveAuth({ token: 'stored-token', user: USER })

    expect(await getStoredAuth()).toMatchObject({ expiry: null })
    const stored = await browser.storage.local.get(STORAGE_TOKEN_EXPIRY_KEY)
    expect(stored[STORAGE_TOKEN_EXPIRY_KEY]).toBeUndefined()
  })
})
