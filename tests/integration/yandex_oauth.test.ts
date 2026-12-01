import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'vitest'
import {
  clearAuth,
  ensureYandexAuth,
  fetchYandexAvatarDataUrl,
  getStoredAuth,
  launchYandexAuth,
  renewStoredAuthIfDue,
  resetRenewBackoff,
  saveAuth,
} from '@/lib/yandex/client'
import {
  buildOAuthRedirectUrl,
  launchWebAuthFlow,
  type OAuthRedirectUrlOptions,
} from '@/tests/setup/browser_mock'

function assertCalledOnce(mock: { mock: { calls: unknown[] } }): void {
  assert.equal(mock.mock.calls.length, 1)
}

function assertNotCalled(mock: { mock: { calls: unknown[] } }): void {
  assert.equal(mock.mock.calls.length, 0)
}

function assertStringContains(value: string, substring: string): void {
  const contains = value.includes(substring)
  assert.ok(contains)
}

const DAY_MS = 24 * 60 * 60 * 1000

function getLaunchWebAuthFlowCallUrl(): string {
  const call = launchWebAuthFlow.mock.calls[0] as unknown as [{ url?: string }]
  assert.ok(call !== undefined)
  const url = call[0]?.url
  assert.ok(url !== undefined)
  return url
}

function parseLaunchWebAuthFlowUrl(): URL {
  const callUrl = getLaunchWebAuthFlowCallUrl()
  return new URL(callUrl)
}

function parseLastLaunchWebAuthFlowUrl(): URL {
  const calls = launchWebAuthFlow.mock.calls
  const call = calls[calls.length - 1] as unknown as [{ url?: string }]
  assert.ok(call !== undefined)
  const url = call[0]?.url
  assert.ok(url !== undefined)
  return new URL(url)
}

function mockOAuthRedirectUrl(options: OAuthRedirectUrlOptions = {}): void {
  const redirectUrl = buildOAuthRedirectUrl(options)
  launchWebAuthFlow.mockResolvedValueOnce(redirectUrl)
}

async function resetAuth(): Promise<void> {
  await clearAuth()
  // Пауза после неудачного продления живёт в модуле: без сброса один
  // сценарий гасил бы попытки в следующем.
  resetRenewBackoff()
}

async function authHappyPath(): Promise<void> {
  const auth = await launchYandexAuth({ interactive: true })

  assert.equal(auth.token, 'test-token')
  assert.equal(auth.user.login, 'testuser')
  assertCalledOnce(launchWebAuthFlow)

  const authUrl = parseLaunchWebAuthFlowUrl()
  assert.equal(authUrl.origin, 'https://oauth.yandex.ru')

  const responseType = authUrl.searchParams.get('response_type')
  assert.equal(responseType, 'token')

  const redirectUri = authUrl.searchParams.get('redirect_uri')
  assert.equal(redirectUri, 'https://extension-id.chromiumapp.org/')

  const scope = authUrl.searchParams.get('scope') ?? ''
  assertStringContains(scope, 'cloud_api:disk.write')

  // `expires_in` из ответа превращается в дату: по ней планируется продление.
  assert.ok(auth.expiry !== null)
  assert.equal(auth.expiry.ttlMs, 365 * DAY_MS)
  assert.ok(auth.expiry.expiresAt > Date.now())
}
async function avatarPortrait(): Promise<void> {
  const dataUrl = await fetchYandexAvatarDataUrl({ avatarId: '131652443' })
  assert.ok(dataUrl !== null)
  assert.match(dataUrl, /^data:image\/png;base64,/)
}

async function noSilentAfterLogout(): Promise<void> {
  await saveAuth({
    token: 'stored-token',
    user: { id: '1', login: 'cached' },
  })
  await clearAuth({ explicit: true })

  const auth = await ensureYandexAuth({ interactive: false })

  assert.equal(auth, null)
  assertNotCalled(launchWebAuthFlow)
}

async function cachedSession(): Promise<void> {
  await saveAuth({
    token: 'stored-token',
    user: { id: '1', login: 'cached' },
  })

  const auth = await ensureYandexAuth({ interactive: false })

  assert.ok(auth !== null)
  assert.equal(auth.token, 'stored-token')
  assert.equal(auth.user.login, 'testuser')
  assert.equal(auth.user.defaultAvatarId, '131652443')
  assertNotCalled(launchWebAuthFlow)
}

async function refreshExpiredToken(): Promise<void> {
  await saveAuth({
    token: 'expired-token',
    user: { id: '1', login: 'old' },
  })

  const auth = await ensureYandexAuth({ interactive: false })

  assert.ok(auth !== null)
  assert.equal(auth.token, 'test-token')
  assertCalledOnce(launchWebAuthFlow)

  const storedAuth = await getStoredAuth()
  assert.ok(storedAuth !== null)
  assert.equal(storedAuth.token, 'test-token')
}

async function silentUnavailable(): Promise<void> {
  const accessError = new Error('did not approve access')
  launchWebAuthFlow.mockRejectedValueOnce(accessError)

  const auth = await ensureYandexAuth({ interactive: false })

  assert.equal(auth, null)
}

async function noExpiryWithoutExpiresIn(): Promise<void> {
  mockOAuthRedirectUrl({ expiresIn: null })

  const auth = await ensureYandexAuth({ interactive: true })

  // Срок неизвестен — выдумывать TTL нельзя, остаётся реактивный путь по 401.
  assert.ok(auth !== null)
  assert.equal(auth.expiry, null)
  const storedAuth = await getStoredAuth()
  assert.equal(storedAuth?.expiry, null)
}

async function renewsBeforeExpiry(): Promise<void> {
  await saveAuth({
    token: 'stored-token',
    user: { id: '1', login: 'cached' },
    expiry: { expiresAt: Date.now() + 2 * DAY_MS, ttlMs: 365 * DAY_MS },
  })
  mockOAuthRedirectUrl()

  const auth = await ensureYandexAuth({ interactive: false })

  assert.ok(auth !== null)
  assert.equal(auth.token, 'test-token')
  assertCalledOnce(launchWebAuthFlow)

  const storedAuth = await getStoredAuth()
  assert.ok(storedAuth?.expiry !== null && storedAuth?.expiry !== undefined)
  assert.ok(storedAuth.expiry.expiresAt > Date.now() + 300 * DAY_MS)
}

async function doesNotRenewFarFromExpiry(): Promise<void> {
  await saveAuth({
    token: 'stored-token',
    user: { id: '1', login: 'cached' },
    expiry: { expiresAt: Date.now() + 300 * DAY_MS, ttlMs: 365 * DAY_MS },
  })

  const auth = await ensureYandexAuth({ interactive: false })

  assert.ok(auth !== null)
  assert.equal(auth.token, 'stored-token')
  assertNotCalled(launchWebAuthFlow)
}

const MINUTE_MS = 60 * 1000

async function failedRenewalBacksOff(): Promise<void> {
  const now = Date.now()
  await saveAuth({
    token: 'stored-token',
    user: { id: '1', login: 'cached' },
    expiry: { expiresAt: now + 2 * DAY_MS, ttlMs: 365 * DAY_MS },
  })
  launchWebAuthFlow.mockRejectedValue(new Error('network is down'))

  await renewStoredAuthIfDue({ now: () => now })
  await renewStoredAuthIfDue({ now: () => now + 59 * MINUTE_MS })
  assertCalledOnce(launchWebAuthFlow)

  await renewStoredAuthIfDue({ now: () => now + 61 * MINUTE_MS })
  assert.equal(launchWebAuthFlow.mock.calls.length, 2)
}

async function interactiveRenewsWithoutPassport(): Promise<void> {
  await saveAuth({
    token: 'stored-token',
    user: { id: '1', login: 'cached' },
    expiry: { expiresAt: Date.now() + 2 * DAY_MS, ttlMs: 365 * DAY_MS },
  })
  mockOAuthRedirectUrl()

  const auth = await ensureYandexAuth({ interactive: true })

  // Токен продлён молча: окно выбора аккаунта не понадобилось.
  assert.ok(auth !== null)
  assert.equal(auth.token, 'test-token')
  assertCalledOnce(launchWebAuthFlow)
  assert.equal(parseLaunchWebAuthFlowUrl().origin, 'https://oauth.yandex.ru')
}

async function interactiveFallsBackToPassport(): Promise<void> {
  await saveAuth({
    token: 'expired-token',
    user: { id: '1', login: 'cached' },
    expiry: { expiresAt: Date.now() + 2 * DAY_MS, ttlMs: 365 * DAY_MS },
  })
  launchWebAuthFlow.mockRejectedValueOnce(new Error('no silent session'))
  mockOAuthRedirectUrl()

  const auth = await ensureYandexAuth({ interactive: true })

  // Молчаливое продление не удалось и старый токен мёртв — показываем
  // обычный выбор аккаунта.
  assert.ok(auth !== null)
  assert.equal(auth.token, 'test-token')
  assert.equal(launchWebAuthFlow.mock.calls.length, 2)
  assert.equal(parseLastLaunchWebAuthFlowUrl().origin, 'https://passport.yandex.ru')
}

async function interactivePassport(): Promise<void> {
  mockOAuthRedirectUrl()

  const auth = await ensureYandexAuth({ interactive: true })

  assert.ok(auth !== null)
  assert.equal(auth.token, 'test-token')
  assertCalledOnce(launchWebAuthFlow)

  const launchUrl = parseLaunchWebAuthFlowUrl()
  assert.equal(launchUrl.origin, 'https://passport.yandex.ru')
  assert.equal(launchUrl.pathname, '/auth/list')

  const retpath = launchUrl.searchParams.get('retpath') ?? ''
  assertStringContains(retpath, 'https://oauth.yandex.ru/authorize')
  assertStringContains(retpath, 'force_confirm=yes')
}

async function interactiveAfterLogout(): Promise<void> {
  await clearAuth({ explicit: true })

  const auth = await ensureYandexAuth({ interactive: true })

  assert.ok(auth !== null)
  assert.equal(auth.token, 'test-token')
  assertCalledOnce(launchWebAuthFlow)

  const launchUrl = parseLaunchWebAuthFlowUrl()
  assert.equal(launchUrl.origin, 'https://passport.yandex.ru')
}

async function invokeLaunchAuth(): Promise<void> {
  await launchYandexAuth()
}

async function invokeLaunchAuthInteractive(): Promise<void> {
  await launchYandexAuth({ interactive: true })
}

async function oauthHashError(): Promise<void> {
  mockOAuthRedirectUrl({ error: 'access_denied', errorDescription: 'User denied' })

  await assert.rejects(invokeLaunchAuth, { message: /OAuth/ })
}

async function rejectMissingScope(): Promise<void> {
  mockOAuthRedirectUrl({ scope: 'login:avatar' })

  await assert.rejects(invokeLaunchAuth, { message: /disk\.write/ })
}

async function authCancelled(): Promise<void> {
  launchWebAuthFlow.mockResolvedValueOnce(undefined as unknown as string)

  await assert.rejects(invokeLaunchAuthInteractive, { message: 'Авторизация отменена' })
}

function oauthTests(): void {
  beforeEach(resetAuth)

  it('launchYandexAuth: парсит токен, проверяет scope и возвращает пользователя', authHappyPath)
  it('fetchYandexAvatarDataUrl: возвращает data URL портрета', avatarPortrait)
  it('ensureYandexAuth: после явного выхода не выполняет silent OAuth', noSilentAfterLogout)
  it('ensureYandexAuth: возвращает сохранённую сессию без launchWebAuthFlow', cachedSession)
  it('ensureYandexAuth: при просроченном токене запускает silent OAuth', refreshExpiredToken)
  it('launchYandexAuth: без expires_in срок остаётся неизвестным', noExpiryWithoutExpiresIn)
  it('ensureYandexAuth: продлевает токен заранее, без окна входа', renewsBeforeExpiry)
  it('ensureYandexAuth: не продлевает токен, если срок ещё далёк', doesNotRenewFarFromExpiry)
  it('renewStoredAuthIfDue: после неудачи не повторяет попытку каждый раз', failedRenewalBacksOff)
  it(
    'ensureYandexAuth: interactive сначала продлевает токен молча',
    interactiveRenewsWithoutPassport,
  )
  it('ensureYandexAuth: interactive откатывается к выбору аккаунта', interactiveFallsBackToPassport)
  it(
    'ensureYandexAuth: без interactive возвращает null, если silent OAuth недоступен',
    silentUnavailable,
  )
  it('ensureYandexAuth: с interactive открывает выбор аккаунта через Passport', interactivePassport)
  it(
    'ensureYandexAuth: после явного выхода interactive не выполняет silent OAuth',
    interactiveAfterLogout,
  )
  it('launchYandexAuth: пробрасывает OAuth-ошибку из hash', oauthHashError)
  it('launchYandexAuth: отклоняет токен без cloud_api:disk.write', rejectMissingScope)
  it('launchYandexAuth: обрабатывает отмену пользователем', authCancelled)
}

describe('OAuth', oauthTests)
