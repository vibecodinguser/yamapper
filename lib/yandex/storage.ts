import { browser } from 'wxt/browser'
import {
  STORAGE_EXPLICIT_LOGOUT_KEY,
  STORAGE_TOKEN_EXPIRY_KEY,
  STORAGE_TOKEN_KEY,
  STORAGE_USER_KEY,
  type YandexUser,
} from './constants'
import type { TokenExpiry } from './token_expiry'

export type StoredAuth = {
  token: string
  user: YandexUser
  /** `null` — срок неизвестен: токены, сохранённые до появления даты истечения. */
  expiry: TokenExpiry | null
}

/** Разбирает метку срока из хранилища: чужие и битые значения — «срок неизвестен». */
const readStoredExpiry = (raw: unknown): TokenExpiry | null => {
  if (!raw || typeof raw !== 'object') return null
  const candidate = raw as Record<string, unknown>
  const expiresAt = candidate.expiresAt
  const ttlMs = candidate.ttlMs
  if (typeof expiresAt !== 'number' || typeof ttlMs !== 'number') return null
  if (!Number.isFinite(expiresAt) || !Number.isFinite(ttlMs)) return null
  return { expiresAt, ttlMs }
}

export const getStoredAuth = async (): Promise<StoredAuth | null> => {
  let result: StoredAuth | null = null
  const stored = await browser.storage.local.get([
    STORAGE_TOKEN_KEY,
    STORAGE_USER_KEY,
    STORAGE_TOKEN_EXPIRY_KEY,
  ])
  const token = stored[STORAGE_TOKEN_KEY] as string | undefined
  const user = stored[STORAGE_USER_KEY] as YandexUser | undefined
  if (token && user) {
    result = { token, user, expiry: readStoredExpiry(stored[STORAGE_TOKEN_EXPIRY_KEY]) }
  }
  return result
}

export const saveAuth = async ({
  token,
  user,
  expiry = null,
}: {
  token: string
  user: YandexUser
  expiry?: TokenExpiry | null
}): Promise<void> => {
  await browser.storage.local.set({
    [STORAGE_TOKEN_KEY]: token,
    [STORAGE_USER_KEY]: user,
  })
  if (expiry) {
    await browser.storage.local.set({ [STORAGE_TOKEN_EXPIRY_KEY]: expiry })
  } else {
    await browser.storage.local.remove(STORAGE_TOKEN_EXPIRY_KEY)
  }
  await browser.storage.local.remove(STORAGE_EXPLICIT_LOGOUT_KEY)
}

/**
 * Записывает профиль, не трогая срок, если тот изменился с момента чтения.
 *
 * `saveAuth` пишет все три ключа разом и потому воскрешает дату, прочитанную
 * до свежего `saveAuth` или ручной подмены. Обновлению профиля срок не
 * принадлежит: чуждый ему ключ остаётся как есть.
 */
export const updateStoredUser = async ({
  token,
  user,
  expectedExpiry,
}: {
  /** Токен, для которого обновляли профиль: смена токена делает запись чужой. */
  token: string
  user: YandexUser
  /** Срок, прочитанный вместе с профилем; `null` — срока не было. */
  expectedExpiry: TokenExpiry | null
}): Promise<void> => {
  const stored = await browser.storage.local.get([STORAGE_TOKEN_KEY, STORAGE_TOKEN_EXPIRY_KEY])

  const currentToken = stored[STORAGE_TOKEN_KEY] as string | undefined
  if (currentToken !== token) return
  const currentExpiry = readStoredExpiry(stored[STORAGE_TOKEN_EXPIRY_KEY])
  if (sameExpiry(currentExpiry, expectedExpiry)) {
    await browser.storage.local.set({ [STORAGE_USER_KEY]: user })
    return
  }
  // Срок подменили или продлили: оставляем хранилище таким, каким его нашли.
}

const sameExpiry = (a: TokenExpiry | null, b: TokenExpiry | null): boolean => {
  if (a === null || b === null) return a === b
  return a.expiresAt === b.expiresAt && a.ttlMs === b.ttlMs
}

export const clearAuth = async ({
  explicit = false,
}: {
  explicit?: boolean
} = {}): Promise<void> => {
  await browser.storage.local.remove([
    STORAGE_TOKEN_KEY,
    STORAGE_USER_KEY,
    STORAGE_TOKEN_EXPIRY_KEY,
  ])
  if (explicit) {
    await browser.storage.local.set({ [STORAGE_EXPLICIT_LOGOUT_KEY]: true })
  }
}

export const isExplicitLogout = async (): Promise<boolean> => {
  const stored = await browser.storage.local.get(STORAGE_EXPLICIT_LOGOUT_KEY)
  return Boolean(stored[STORAGE_EXPLICIT_LOGOUT_KEY])
}
