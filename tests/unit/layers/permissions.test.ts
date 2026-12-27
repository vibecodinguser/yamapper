import { beforeEach, describe, expect, it } from 'vitest'
import {
  requestTileHostPermission,
  requestTileHostPermissions,
  tileOriginPatternFromUrl,
} from '@/lib/layers/permissions'
import { permissionsMock, resetBrowserMocks } from '../../setup/browser_mock'

describe('разрешения тайловых подложек', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
  })

  it('строит шаблон разрешения по URL подложки', () => {
    expect(tileOriginPatternFromUrl('https://tiles.example.com/{z}/{x}/{y}.png')).toBe(
      'https://tiles.example.com/*',
    )
    expect(tileOriginPatternFromUrl('https://{s}.tiles.example.com/{z}/{x}/{y}.png')).toBe(
      'https://a.tiles.example.com/*',
    )
    expect(tileOriginPatternFromUrl('https://wms.example.com:8443/service')).toBe(
      'https://wms.example.com:8443/*',
    )
    expect(tileOriginPatternFromUrl('http://tiles.example.com/{z}/{x}/{y}.png')).toBeNull()
    expect(tileOriginPatternFromUrl('не url')).toBeNull()
  })

  it('запрашивает доступ к хосту подложки', async () => {
    const url = 'https://tiles.example.com/{z}/{x}/{y}.png'
    await expect(requestTileHostPermission(url)).resolves.toBe(true)
    expect(permissionsMock.request).toHaveBeenCalledWith({
      origins: ['https://tiles.example.com/*'],
    })
  })

  it('объединяет хосты набора подложек в один запрос', async () => {
    await expect(
      requestTileHostPermissions([
        'https://nspd.gov.ru/api/aeggis/v4/36048/wms',
        'https://nspd.gov.ru/api/aeggis/v4/876367/wms',
        'https://tiles.example.com/{z}/{x}/{y}.png',
        'http://ignored.example.com/{z}/{x}/{y}.png',
      ]),
    ).resolves.toBe(true)
    expect(permissionsMock.request).toHaveBeenCalledWith({
      origins: ['https://nspd.gov.ru/*', 'https://tiles.example.com/*'],
    })
  })

  it('возвращает false при отказе и невалидном URL', async () => {
    permissionsMock.denyNextRequest()
    await expect(
      requestTileHostPermission('https://tiles.example.com/{z}/{x}/{y}.png'),
    ).resolves.toBe(false)
    await expect(
      requestTileHostPermission('http://tiles.example.com/{z}/{x}/{y}.png'),
    ).resolves.toBe(false)
  })
})
