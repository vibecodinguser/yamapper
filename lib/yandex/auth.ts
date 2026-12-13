import { ProcessingError } from '@/lib/errors'
import { PERMISSION_REQUIRED } from '@/lib/notes/storage/errors'
import { fetchYandexUser, verifyDiskAccess } from './auth_client'
import { launchYandexAuth } from './auth_flow'
import { loadUserAvatarDataUrl } from './avatar'
import type { AuthPayload, YandexUser } from './constants'
import { hasYandexPermissions } from './permissions'
import {
  clearAuth,
  getStoredAuth,
  isExplicitLogout,
  type StoredAuth,
  saveAuth,
  updateStoredUser,
} from './storage'
import { shouldRenewToken, type TokenExpiry } from './token_expiry'

export * from './auth_client'
export * from './auth_flow'
export * from './token_expiry'

const isStoredAuthValid = async ({ token }: { token: string }): Promise<boolean> => {
  try {
    await verifyDiskAccess({ token })
    return true
  } catch {
    return false
  }
}

const refreshStoredUserProfile = async ({
  token,
  user,
  expiry,
}: {
  token: string
  user: YandexUser
  expiry?: TokenExpiry | null
}): Promise<YandexUser> => {
  try {
    const fresh = await fetchYandexUser({ token })
    // Срок пишем, только если он не менялся, пока шёл запрос. Иначе запись
    // профиля возвращала бы дату, прочитанную до свежего `saveAuth` или
    // ручной подмены в `storage.local`, и следующая проверка продления
    // видела бы устаревший срок.
    await updateStoredUser({ token, user: fresh, expectedExpiry: expiry ?? null })
    return fresh
  } catch {
    return user
  }
}

export const buildAuthPayload = async (
  auth: { token: string; user: YandexUser; expiry?: TokenExpiry | null } | null,
): Promise<AuthPayload> => {
  if (auth) {
    const user = await refreshStoredUserProfile({
      token: auth.token,
      user: auth.user,
      expiry: auth.expiry,
    })
    const avatarDataUrl = await loadUserAvatarDataUrl(user)
    return { user, avatarDataUrl }
  }
  return { user: null, avatarDataUrl: null }
}

/**
 * Молчаливое продление сохранённого токена.
 *
 * Продлеваемый токен Яндекса обновляется при каждой авторизации с ним, поэтому
 * повторный `launchWebAuthFlow` без `interactive` даёт новый срок без окна.
 * Неудача не ошибка: старый токен мог ещё работать, а мог и нет — тогда
 * сработает реактивный путь по `401`.
 */
const renewStoredAuthSilently = async (): Promise<boolean> => {
  // Чужое окно входа уже открыто: второй `launchWebAuthFlow` Chromium всё
  // равно не пустит, поэтому сначала ждём. Если окно закроется и продление
  // станет возможным — пробуем; не дождались — тихо выходим, вход ниже
  // отработает сам.
  if (!(await waitForAuthFlowToFinish())) return false

  authFlowInFlight = true
  try {
    const auth = await launchYandexAuth({ interactive: false })
    await saveAuth(auth)
    return true
  } catch (error: unknown) {
    // Продление было упреждающим: показывать пользователю нечего.
    console.info('[yamapper] silent token renewal skipped:', errorMessage(error))
    return false
  } finally {
    authFlowInFlight = false
  }
}

/**
 * Пауза между неудачными попытками продления.
 *
 * Без неё отозванный доступ заставлял бы `createPorts` запускать молчаливый
 * OAuth на каждое сообщение заметок — то есть на каждую правку. Попытки
 * редкие: следующий шанс через час или после перезапуска service worker.
 */
const RENEW_RETRY_MS = 60 * 60 * 1000

/** Время последней неудачной попытки; `null` — попыток ещё не было. */
let lastRenewAttemptAt: number | null = null

/**
 * Сколько ждать освобождения окна OAuth, прежде чем сдаться.
 *
 * Chromium пускает только один `launchWebAuthFlow` одновременно, а продление
 * вызывается из тех же точек, что и явный вход. Пока окно входа открыто,
 * попытка продления — это чужая, уже занятая сессия.
 */
const AUTH_FLOW_WAIT_MS = 15_000
const AUTH_FLOW_POLL_MS = 250

/**
 * Идёт ли уже окно OAuth.
 *
 * Флаг в памяти, а не в хранилище: окно живёт в service worker, и после его
 * перезапуска никаких сессий не остаётся.
 */
let authFlowInFlight = false

/**
 * Сообщение для диагностики: почему продление, которое уже требовалось,
 * не случилось.
 *
 * Штатный случай «срок ещё не подошёл» намеренно не логируется: функция
 * вызывается на каждое открытие заметок, и строка была бы шумом. Сюда
 * попадают только реальные отказы — вышел пользователь, нет разрешений,
 * недавняя неудачная попытка.
 *
 * `console.info`, а не `debug`: политика «Default» в DevTools не показывает
 * подробный уровень, и ручной прогон оставался бы без подсказки.
 *
 * В строку кладётся то, что функция **реально прочитала** из хранилища, а не
 * то, что помнит человек: при ручном прогоне это единственный способ отличить
 * «продления не было» от «в хранилище лежит не та дата».
 */
const logRenewSkip = (reason: string, expiry: { expiresAt: number }): void => {
  const expires = new Date(expiry.expiresAt).toISOString()
  console.info(`[yamapper] token renewal skipped: ${reason}, expiresAt ${expires}`)
}

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Ждёт, пока чужое окно OAuth закроется. `false` — оно так и не освободилось. */
const waitForAuthFlowToFinish = async (): Promise<boolean> => {
  const deadline = Date.now() + AUTH_FLOW_WAIT_MS
  while (authFlowInFlight && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, AUTH_FLOW_POLL_MS))
  }
  return !authFlowInFlight
}

/**
 * Разрешает немедленную попытку продления.
 *
 * Нужна после явного входа: пользователь только что дал доступ, ждать час
 * до следующей попытки нелепо. В тестах сбрасывает состояние между случаями.
 */
export const resetRenewBackoff = (): void => {
  lastRenewAttemptAt = null
}

/**
 * Продлевает токен, если до истечения осталось меньше порога.
 *
 * Вызывается там, где токен вот-вот понадобится (восстановление сессии,
 * открытие заметок), и ничего не делает, пока срок не подошёл: ни сети, ни
 * окна, ни записи в хранилище. Токены без сохранённого срока (выданные до
 * появления даты истечения) остаются на реактивном пути — дата появится при
 * следующем обычном входе.
 */
export const renewStoredAuthIfDue = async ({
  now = Date.now,
}: {
  now?: () => number
} = {}): Promise<void> => {
  const stored = await getStoredAuth()
  if (!stored?.expiry) return
  const moment = now()
  // Срок ещё далёк — это штатное состояние, а не отказ: продление вызывается
  // на каждое открытие заметок, и строка в консоли была бы шумом.
  if (!shouldRenewToken({ expiry: stored.expiry, now: moment })) return
  if (lastRenewAttemptAt !== null && moment - lastRenewAttemptAt < RENEW_RETRY_MS) {
    logRenewSkip('прошлая попытка была недавно', stored.expiry)
    return
  }
  if (await isExplicitLogout()) {
    logRenewSkip('пользователь вышел', stored.expiry)
    return
  }
  if (!(await hasYandexPermissions())) {
    logRenewSkip('нет разрешений Яндекс', stored.expiry)
    return
  }

  lastRenewAttemptAt = moment
  if (await renewStoredAuthSilently()) {
    lastRenewAttemptAt = null
    return
  }
}

/**
 * Восстанавливает сессию, не показывая экран входа.
 *
 * Без разрешений браузера на домены Яндекса сетевой запрос обречён, а
 * `launchWebAuthFlow` без жеста пользователя откроет окно поверх страницы.
 * Поэтому в этом состоянии расширение молчит: до включения «Блокнота» или
 * «НСПД» оно не делает ни одного запроса к Яндексу (ADR 0022).
 *
 * Для интерактивного входа разрешения обязательны: без `identity` в фоне
 * вообще нет `browser.identity`, и `launchYandexAuth` падает с TypeError.
 * Выдать их может только клик пользователя на странице расширения, поэтому
 * фон отвечает `PERMISSION_REQUIRED`, а не пытается открыть окно входа.
 */
export const ensureYandexAuth = async ({
  interactive = false,
}: {
  interactive?: boolean
} = {}): Promise<StoredAuth | null> => {
  if (!interactive && (await isExplicitLogout())) {
    return null
  }

  // Сначала упреждающее продление: к моменту проверки токен может быть уже
  // новым, и тогда окно входа не понадобится даже в интерактивном сценарии.
  // Молчаливая попытка не открывает окно сама — если она не удалась,
  // интерактивный путь ниже отработает как обычно.
  await renewStoredAuthIfDue()

  const stored = await getStoredAuth()
  if (!(await hasYandexPermissions())) {
    if (!interactive) {
      // Токен остаётся в хранилище: как только разрешения выдадут, сессия
      // восстановится без повторного входа.
      return null
    }
    throw new ProcessingError(
      PERMISSION_REQUIRED,
      'Yandex permissions are required for interactive sign-in',
    )
  }

  if (stored && (await isStoredAuthValid({ token: stored.token }))) {
    const user = await refreshStoredUserProfile({
      token: stored.token,
      user: stored.user,
      expiry: stored.expiry,
    })
    // Срок остаётся тем, что лежит в хранилище сейчас: `renewStoredAuthIfDue`
    // мог продлить токен, пока ожидался ответ. Возвращаем прочитанный срок,
    // но не перезаписываем им хранилище.
    return { token: stored.token, user, expiry: stored.expiry }
  }

  if (stored) {
    await clearAuth()
  }

  if (interactive) {
    // Окно входа не должно столкнуться с идущим продлением: Chromium
    // разрешает только один `launchWebAuthFlow`.
    await waitForAuthFlowToFinish()
    authFlowInFlight = true
    try {
      const auth = await launchYandexAuth({ interactive: true, forceConfirm: true })
      await saveAuth(auth)
      resetRenewBackoff()
      return auth
    } finally {
      authFlowInFlight = false
    }
  }

  try {
    const auth = await launchYandexAuth({ interactive: false })
    await saveAuth(auth)
    return auth
  } catch {
    return null
  }
}
