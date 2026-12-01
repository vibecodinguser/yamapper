import { describe, expect, it } from 'vitest'
import { computeTokenExpiry, RENEW_BEFORE_MS, shouldRenewToken } from '@/lib/yandex/token_expiry'

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = 1_700_000_000_000

describe('computeTokenExpiry', () => {
  it('переводит expires_in из секунд в дату истечения', () => {
    expect(computeTokenExpiry({ expiresIn: 3600, now: NOW })).toEqual({
      expiresAt: NOW + 3600 * 1000,
      ttlMs: 3600 * 1000,
    })
  })

  it('без осмысленного срока возвращает null: выдумывать TTL нельзя', () => {
    expect(computeTokenExpiry({ expiresIn: 0, now: NOW })).toBeNull()
    expect(computeTokenExpiry({ expiresIn: -5, now: NOW })).toBeNull()
    expect(computeTokenExpiry({ expiresIn: Number.NaN, now: NOW })).toBeNull()
  })
})

describe('shouldRenewToken', () => {
  it('длинный токен продлевает за неделю до истечения', () => {
    const longTtl = { expiresAt: NOW + 60 * DAY_MS, ttlMs: 365 * DAY_MS }

    expect(shouldRenewToken({ expiry: longTtl, now: NOW })).toBe(false)
    expect(
      shouldRenewToken({
        expiry: { ...longTtl, expiresAt: NOW + RENEW_BEFORE_MS - 1 },
        now: NOW,
      }),
    ).toBe(true)
  })

  it('короткий токен продлевает на половине срока, а не на каждом открытии', () => {
    const shortTtl = { expiresAt: NOW + 10 * DAY_MS, ttlMs: 10 * DAY_MS }

    expect(shouldRenewToken({ expiry: shortTtl, now: NOW })).toBe(false)
    expect(
      shouldRenewToken({ expiry: { ...shortTtl, expiresAt: NOW + 4 * DAY_MS }, now: NOW }),
    ).toBe(true)
  })

  it('истёкший токен требует продления', () => {
    const expired = { expiresAt: NOW - 1, ttlMs: 365 * DAY_MS }
    expect(shouldRenewToken({ expiry: expired, now: NOW })).toBe(true)
  })
})
