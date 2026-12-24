import { afterEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { handleGetNspdPermissions } from '@/lib/background/nspd_permissions'
import * as nspdAccessModule from '@/lib/nspd/content_scripts'

const nmapsSender = {
  id: browser.runtime.id,
  tab: { id: 1, url: 'https://n.maps.yandex.ru/#!/?z=12' },
}

const foreignSender = {
  id: 'foreign-extension',
  tab: { id: 2, url: 'https://evil.example/' },
}

describe('handleGetNspdPermissions', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('отвечает состоянием доступа к nspd.gov.ru для вкладки карты', async () => {
    vi.spyOn(nspdAccessModule, 'hasNspdHostAccess').mockResolvedValue(true)
    const sendResponse = vi.fn()

    expect(handleGetNspdPermissions({}, nmapsSender, sendResponse)).toBe(true)
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ granted: true }))
  })

  it('отклоняет сообщение от недоверенного отправителя', () => {
    const sendResponse = vi.fn()

    handleGetNspdPermissions({}, foreignSender, sendResponse)
    expect(sendResponse).toHaveBeenCalledWith({ granted: false })
  })
})
