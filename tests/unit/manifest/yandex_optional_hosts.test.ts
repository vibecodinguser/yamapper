import { describe, expect, it } from 'vitest'
import {
  isIdentityOptional,
  type ManifestPermissions,
  moveYandexPermissionsToOptional,
  NMAPS_HOST_PATTERN,
  YANDEX_HOST_PATTERNS,
  YANDEX_PERMISSION_REQUEST,
} from '@/lib/manifest/yandex_optional_hosts'

const buildManifest = (overrides: Partial<ManifestPermissions> = {}): ManifestPermissions => ({
  manifest_version: 3,
  permissions: ['storage', 'scripting', 'activeTab', 'tabs', 'identity'],
  host_permissions: [NMAPS_HOST_PATTERN, ...YANDEX_HOST_PATTERNS],
  ...overrides,
})

describe('yandex_optional_hosts', () => {
  it('в MV3 убирает домены Яндекса и identity из обязательных разрешений', () => {
    const manifest = buildManifest()

    moveYandexPermissionsToOptional(manifest, 'chrome')

    expect(manifest.host_permissions).toEqual([NMAPS_HOST_PATTERN])
    expect(manifest.permissions).toEqual(['storage', 'scripting', 'activeTab', 'tabs'])
    expect(manifest.optional_permissions).toEqual(['identity'])
    expect(manifest.optional_host_permissions).toEqual([...YANDEX_HOST_PATTERNS])
  })

  it('оставляет домен редактора обязательным: без него не работает вход', () => {
    const manifest = buildManifest()

    moveYandexPermissionsToOptional(manifest, 'chrome')

    expect(manifest.host_permissions).toContain(NMAPS_HOST_PATTERN)
  })

  it('в MV2 кладёт identity и хосты в optional_permissions', () => {
    const manifest = buildManifest({ manifest_version: 2, optional_host_permissions: undefined })

    moveYandexPermissionsToOptional(manifest, 'chrome')

    expect(manifest.permissions).not.toContain('identity')
    expect(manifest.optional_permissions).toEqual(['identity', ...YANDEX_HOST_PATTERNS])
    expect(manifest.optional_host_permissions).toBeUndefined()
  })

  it('в Firefox оставляет identity обязательным: Mozilla его необязательным не принимает', () => {
    const manifest = buildManifest({ manifest_version: 2, optional_host_permissions: undefined })

    moveYandexPermissionsToOptional(manifest, 'firefox')

    // Публикация падала с «Invalid optional_permissions "identity" at 0».
    expect(manifest.optional_permissions).not.toContain('identity')
    expect(manifest.permissions).toContain('identity')
    // Хосты Яндекса при этом всё равно уходят из обязательных.
    expect(manifest.host_permissions).toEqual([NMAPS_HOST_PATTERN])
    expect(manifest.optional_permissions).toEqual([...YANDEX_HOST_PATTERNS])
  })

  it('в Firefox MV3 тоже не делает identity необязательным', () => {
    const manifest = buildManifest()

    moveYandexPermissionsToOptional(manifest, 'firefox')

    expect(manifest.permissions).toContain('identity')
    expect(manifest.optional_permissions ?? []).not.toContain('identity')
    expect(manifest.optional_host_permissions).toEqual([...YANDEX_HOST_PATTERNS])
  })

  it('не дублирует записи при повторном вызове', () => {
    const manifest = buildManifest()

    moveYandexPermissionsToOptional(manifest, 'chrome')
    moveYandexPermissionsToOptional(manifest, 'chrome')

    expect(manifest.optional_permissions).toEqual(['identity'])
    expect(manifest.optional_host_permissions).toEqual([...YANDEX_HOST_PATTERNS])
  })

  it('сохраняет уже объявленные необязательные хосты (НСПД)', () => {
    const manifest = buildManifest({
      optional_host_permissions: ['https://nspd.gov.ru/*'],
    })

    moveYandexPermissionsToOptional(manifest, 'chrome')

    expect(manifest.optional_host_permissions).toEqual([
      'https://nspd.gov.ru/*',
      ...YANDEX_HOST_PATTERNS,
    ])
  })

  it('просит одним вызовом и identity, и все хосты', () => {
    // В тестах цель сборки не задана: это ветка Chromium, где identity
    // объявлен необязательным и его нужно запрашивать.
    expect(YANDEX_PERMISSION_REQUEST.permissions).toEqual(['identity'])
    expect(YANDEX_PERMISSION_REQUEST.origins).toEqual([...YANDEX_HOST_PATTERNS])
  })

  it('считает identity необязательным везде, кроме Firefox', () => {
    expect(isIdentityOptional('chrome')).toBe(true)
    expect(isIdentityOptional('edge')).toBe(true)
    expect(isIdentityOptional('firefox')).toBe(false)
  })
})
