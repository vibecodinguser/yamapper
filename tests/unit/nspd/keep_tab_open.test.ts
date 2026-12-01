import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import {
  NSPD_KEEP_TAB_OPEN_STORAGE_KEY,
  readKeepNspdTabOpen,
  setKeepNspdTabOpen,
} from '@/lib/nspd/keep_tab_open'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'

describe('настройка «не закрывать вкладку НСПД»', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
  })

  it('по умолчанию вкладка закрывается', async () => {
    expect(await readKeepNspdTabOpen()).toBe(false)
  })

  it('запоминает поставленную галочку', async () => {
    await setKeepNspdTabOpen(true)

    expect(await readKeepNspdTabOpen()).toBe(true)
  })

  it('снятая галочка возвращает закрытие вкладки', async () => {
    await setKeepNspdTabOpen(true)
    await setKeepNspdTabOpen(false)

    expect(await readKeepNspdTabOpen()).toBe(false)
  })

  it('хранит значение под отдельным ключом', async () => {
    await setKeepNspdTabOpen(true)

    const stored = await browser.storage.local.get(NSPD_KEEP_TAB_OPEN_STORAGE_KEY)
    expect(stored[NSPD_KEEP_TAB_OPEN_STORAGE_KEY]).toBe(true)
  })
})
