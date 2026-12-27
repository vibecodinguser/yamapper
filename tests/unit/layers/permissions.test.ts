import { beforeEach, describe, expect, it } from 'vitest'
import { requestTileHostPermission, tileOriginPatternFromUrl } from '@/lib/layers/permissions'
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
