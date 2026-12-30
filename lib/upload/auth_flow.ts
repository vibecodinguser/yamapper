import { browser } from 'wxt/browser'
import { createTranslator, getNativeLocaleSnapshot } from '@/lib/i18n'
import { AUTH_REQUIRED } from '@/lib/notes/storage/errors'
import { requestEnsureAuth } from '@/lib/yandex/auth_message'
import { createUploadLog } from './logs'
import type { UploadAuthResult, UploadLogEntry } from './types'

/**
 * Есть ли среди логов отказ «нужен вход».
 *
 * Смотрим на код, а не на текст: сообщение переводится, а код один и тот же
 * в любом языке и не ломается от правки формулировки.
 */
export const hasUploadAuthError = (logs: UploadLogEntry[]): boolean =>
  logs.some((log) => log.level === 'error' && log.code === AUTH_REQUIRED)

export const ensureUploadAuth = async ({
  onAuthenticated,
}: {
  onAuthenticated?: () => void
}): Promise<UploadAuthResult> => {
  const t = createTranslator(getNativeLocaleSnapshot())
  const authResponse = await requestEnsureAuth({
    interactive: true,
    locale: getNativeLocaleSnapshot(),
  })
  if (!authResponse.ok) {
    return {
      ok: false,
      message: authResponse.error ?? t('upload.authDiskRequired'),
      code: authResponse.code ?? AUTH_REQUIRED,
    }
  }

  onAuthenticated?.()
  return { ok: true }
}

export const buildExpiredSessionLogs = async ({
  priorLogs,
  uploadLogs,
  expireSession,
}: {
  priorLogs: UploadLogEntry[]
  uploadLogs: UploadLogEntry[]
  /** Как завершить сессию: панель шлёт сообщение logout, фон чистит токен сам. */
  expireSession?: () => Promise<void>
}): Promise<UploadLogEntry[]> => {
  const t = createTranslator(getNativeLocaleSnapshot())
  if (expireSession) {
    await expireSession()
  } else {
    await browser.runtime.sendMessage({ action: 'logout', locale: getNativeLocaleSnapshot() })
  }
  return [
    ...priorLogs,
    ...uploadLogs,
    createUploadLog('error', t('upload.sessionExpired'), AUTH_REQUIRED),
  ]
}
