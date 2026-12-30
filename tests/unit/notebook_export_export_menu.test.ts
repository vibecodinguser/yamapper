// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { createTranslator } from '@/lib/i18n'
import type { NmapIndex } from '@/lib/nmap_index'
import {
  NOTEBOOK_EXPORT_ACTION,
  NOTEBOOK_EXPORT_MENU_ID,
  NotebookExportMenu,
} from '@/lib/notebook_export'
import { NOTEBOOK_EXPORT_PERMISSION_OVERLAY_ID } from '@/lib/notebook_export/permission_overlay'
import { GET_YANDEX_PERMISSIONS_ACTION } from '@/lib/notes_permission/protocol'
import { getURL } from '@/tests/setup/browser_mock'

const OBJECT_ID = 'object-1'
const OBJECT_TITLE = 'Участок дороги'
const DATE = '2026-12-26'

const buildIndex = (): NmapIndex => ({
  paths: {
    [OBJECT_ID]: [
      [37.6, 55.7],
      [37.7, 55.8],
    ],
  },
  points: {
    [OBJECT_ID]: { coords: [37.6, 55.7], desc: OBJECT_TITLE },
  },
})

const getMenu = (): HTMLElement | null => document.getElementById(NOTEBOOK_EXPORT_MENU_ID)

const getItem = (selector: string): HTMLButtonElement | null =>
  getMenu()?.querySelector<HTMLButtonElement>(selector) ?? null

const createAnchor = (): HTMLButtonElement => {
  const anchor = document.createElement('button')
  anchor.type = 'button'
  document.body.appendChild(anchor)
  return anchor
}

describe('notebook_export: компактное меню экспорта объекта', () => {
  let notify: ReturnType<typeof vi.fn>
  let sendMessage: ReturnType<typeof vi.spyOn>

  const createMenu = () =>
    new NotebookExportMenu({
      getTranslator: () => createTranslator('ru'),
      notify,
    })

  const openMenu = (menu: NotebookExportMenu) => {
    menu.open(createAnchor(), {
      date: DATE,
      objectId: OBJECT_ID,
      title: OBJECT_TITLE,
    })
  }

  beforeEach(() => {
    notify = vi.fn()
    getURL.mockReturnValue('about:blank')
    sendMessage = vi.spyOn(browser.runtime, 'sendMessage').mockImplementation((async (
      message: unknown,
    ) => {
      const action = (message as { action?: string }).action
      if (action === NOTEBOOK_EXPORT_ACTION) {
        return { ok: true, data: buildIndex() }
      }
      if (action === GET_YANDEX_PERMISSIONS_ACTION) {
        return { granted: true }
      }
      return { ok: true }
    }) as never)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.body.replaceChildren()
    document.head.replaceChildren()
  })

  it('показывает чтение записи, затем форматы и копирование координат', async () => {
    const menu = createMenu()
    openMenu(menu)

    expect(getMenu()?.getAttribute('role')).toBe('menu')
    expect(getMenu()?.textContent).toContain('Чтение записи…')
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: NOTEBOOK_EXPORT_ACTION,
        targetDate: DATE,
      }),
    )

    await vi.waitFor(() => expect(getItem('[data-format="geojson"]')).not.toBeNull())
    expect(getItem('[data-format="geojson"]')?.textContent).toBe('GeoJSON')
    expect(getItem('[data-format="kml"]')?.textContent).toBe('KML')
    expect(getItem('[data-format="gpx"]')?.textContent).toBe('GPX')
    expect(getItem('[data-action="copy"]')?.textContent).toBe('Копировать координаты')
    expect(getMenu()?.querySelectorAll('[role="menuitem"]')).toHaveLength(4)

    menu.teardown()
  })

  it('сохраняет выбранный объект в GeoJSON и закрывает меню', async () => {
    const createObjectURL = vi.fn(() => 'blob:test')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    let downloadedName = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedName = this.download
    })

    const menu = createMenu()
    openMenu(menu)
    await vi.waitFor(() => expect(getItem('[data-format="geojson"]')).not.toBeNull())

    getItem('[data-format="geojson"]')?.click()

    expect(downloadedName).toBe('notebook-2026-12-26-Участок_дороги.geojson')
    expect(notify).toHaveBeenCalledWith('Файл сохранён')
    expect(getMenu()).toBeNull()

    menu.teardown()
  })

  it('копирует координаты объекта и сообщает об успехе', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const menu = createMenu()
    openMenu(menu)
    await vi.waitFor(() => expect(getItem('[data-action="copy"]')).not.toBeNull())

    getItem('[data-action="copy"]')?.click()

    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('Координаты скопированы'))
    expect(writeText).toHaveBeenCalledWith('37.6, 55.7\n37.7, 55.8')
    expect(getMenu()).toBeNull()

    menu.teardown()
  })

  it('автоматически входит в Яндекс и повторяет чтение записи', async () => {
    let downloads = 0
    sendMessage.mockImplementation((async (message: unknown) => {
      const action = (message as { action?: string }).action
      if (action === NOTEBOOK_EXPORT_ACTION) {
        downloads += 1
        return downloads === 1
          ? { ok: false, code: 'AUTH_REQUIRED' }
          : { ok: true, data: buildIndex() }
      }
      if (action === 'login') return { ok: true }
      return { ok: true }
    }) as never)

    const menu = createMenu()
    openMenu(menu)

    await vi.waitFor(() => expect(getItem('[data-format="geojson"]')).not.toBeNull())
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ action: 'login' }))
    expect(downloads).toBe(2)

    menu.teardown()
  })

  it('показывает ошибку входа с кнопкой «Войти»', async () => {
    sendMessage.mockImplementation((async (message: unknown) => {
      const action = (message as { action?: string }).action
      if (action === NOTEBOOK_EXPORT_ACTION) return { ok: false, code: 'AUTH_REQUIRED' }
      if (action === 'login') return { ok: false }
      return { ok: true }
    }) as never)

    const menu = createMenu()
    openMenu(menu)

    await vi.waitFor(() => expect(getItem('[data-action="login"]')).not.toBeNull())
    expect(getMenu()?.textContent).toContain('Войдите в Яндекс')
    expect(getItem('[data-action="login"]')?.textContent).toBe('Войти')

    menu.teardown()
  })

  it('при нехватке доступа показывает «Разрешить доступ» и накладывает оверлей', async () => {
    sendMessage.mockImplementation((async (message: unknown) => {
      const action = (message as { action?: string }).action
      if (action === NOTEBOOK_EXPORT_ACTION) return { ok: false, code: 'PERMISSION_REQUIRED' }
      if (action === GET_YANDEX_PERMISSIONS_ACTION) return { granted: false }
      return { ok: true }
    }) as never)

    const menu = createMenu()
    openMenu(menu)

    await vi.waitFor(() => expect(getItem('[data-action="grant"]')).not.toBeNull())
    expect(getMenu()?.textContent).toContain('Нужен доступ к Яндекс.Диску')
    expect(getItem('[data-action="grant"]')?.textContent).toBe('Разрешить доступ')
    await vi.waitFor(() =>
      expect(document.getElementById(NOTEBOOK_EXPORT_PERMISSION_OVERLAY_ID)).not.toBeNull(),
    )

    menu.teardown()
    expect(document.getElementById(NOTEBOOK_EXPORT_PERMISSION_OVERLAY_ID)).toBeNull()
  })

  it('закрывается по Escape и возвращает фокус на якорь', async () => {
    const menu = createMenu()
    const anchor = createAnchor()
    menu.open(anchor, { date: DATE, objectId: OBJECT_ID, title: OBJECT_TITLE })
    await vi.waitFor(() => expect(getItem('[data-format="geojson"]')).not.toBeNull())

    expect(document.activeElement).toBe(getItem('[data-format="geojson"]'))
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    )
    expect(document.activeElement).toBe(getItem('[data-format="kml"]'))

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(getMenu()).toBeNull()
    expect(document.activeElement).toBe(anchor)

    menu.teardown()
  })

  it('закрывается по клику вне меню и повторным вызовом на том же якоре', async () => {
    const menu = createMenu()
    const anchor = createAnchor()
    menu.toggle(anchor, { date: DATE, objectId: OBJECT_ID, title: OBJECT_TITLE })
    await vi.waitFor(() => expect(getMenu()).not.toBeNull())

    menu.toggle(anchor, { date: DATE, objectId: OBJECT_ID, title: OBJECT_TITLE })
    expect(getMenu()).toBeNull()

    menu.toggle(anchor, { date: DATE, objectId: OBJECT_ID, title: OBJECT_TITLE })
    await vi.waitFor(() => expect(getMenu()).not.toBeNull())
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(getMenu()).toBeNull()

    menu.teardown()
  })
})
