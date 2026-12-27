import { describe, expect, it } from 'vitest'
import { moveTileHostPermissionsToOptional } from '@/lib/manifest/tile_host_permissions'

describe('moveTileHostPermissionsToOptional', () => {
  it('в MV3 добавляет общий HTTPS-паттерн в optional_host_permissions', () => {
    const manifest = {
      manifest_version: 3,
      optional_host_permissions: ['https://cloud-api.yandex.net/*'],
    }
    moveTileHostPermissionsToOptional(manifest)
    expect(manifest.optional_host_permissions).toEqual([
      'https://cloud-api.yandex.net/*',
      'https://*/*',
    ])
  })

  it('в MV2 добавляет паттерн в optional_permissions', () => {
    const manifest = {
      manifest_version: 2,
      optional_permissions: ['https://cloud-api.yandex.net/*'],
    }
    moveTileHostPermissionsToOptional(manifest)
    expect(manifest.optional_permissions).toEqual(['https://cloud-api.yandex.net/*', 'https://*/*'])
  })
})
