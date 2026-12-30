// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { createTranslator } from '@/lib/i18n'
import type { NmapIndex } from '@/lib/nmap_index'
import {
  NOTEBOOK_EXPORT_ACTION,
  NOTEBOOK_EXPORT_DIALOG_ID,
  NotebookExportDialog,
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

const getDialog = (): HTMLElement | null => document.getElementById(NOTEBOOK_EXPORT_DIALOG_ID)

const getButton = (selector: string): HTMLButtonElement | null =>
  getDialog()?.querySelector<HTMLButtonElement>(selector) ?? null

const getRadio = (format: string): HTMLInputElement | null =>
  getDialog()?.querySelector<HTMLInputElement>(`input[data-format="${format}"]`) ?? null

const createAnchor = (): HTMLButtonElement => {
  const anchor = document.createElement('button')
  anchor.type = 'button'
  document.body.appendChild(anchor)
  return anchor
}

describe('notebook_export: диалог экспорта объекта', () => {
  let notify: ReturnType<typeof vi.fn>
  let sendMessage: ReturnType<typeof vi.spyOn>

  const createDialog = () =>
    new NotebookExportDialog({
      getTranslator: () => createTranslator('ru'),
      notify,
    })

  const openDialog = (dialog: NotebookExportDialog) => {
    dialog.open(
      {
        date: DATE,
        objectId: OBJECT_ID,
        title: OBJECT_TITLE,
      },
      createAnchor(),
    )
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

  it('показывает чтение записи, затем заголовок, форматы и кнопки диалога', async () => {
    const dialog = createDialog()
    openDialog(dialog)

    expect(getDialog()?.querySelector('[role="dialog"]')).not.toBeNull()
    expect(getDialog()?.textContent).toContain('Экспорт объекта')
    expect(getDialog()?.textContent).toContain('Чтение записи…')
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: NOTEBOOK_EXPORT_ACTION,
        targetDate: DATE,
      }),
    )

    await vi.waitFor(() => expect(getRadio('geojson')).not.toBeNull())
    expect(getDialog()?.textContent).toContain('Объект: Участок дороги')
    expect(getRadio('geojson')?.checked).toBe(true)
    expect(getRadio('kml')?.value).toBe('kml')
    expect(getRadio('gpx')?.value).toBe('gpx')
    expect(getButton('[data-action="copy"]')?.textContent).toBe('Копировать координаты')
    expect(getButton('[data-action="cancel"]')?.textContent).toBe('Отмена')
    expect(getButton('[data-action="export"]')?.textContent).toBe('Экспортировать')

    dialog.teardown()
  })

  it('сохраняет выбранный объект в выбранном формате и закрывает диалог', async () => {
    const createObjectURL = vi.fn(() => 'blob:test')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    let downloadedName = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedName = this.download
    })

    const dialog = createDialog()
    openDialog(dialog)
    await vi.waitFor(() => expect(getRadio('kml')).not.toBeNull())

    const kml = getRadio('kml')
    if (kml) {
      kml.checked = true
      kml.dispatchEvent(new Event('change', { bubbles: true }))
    }
    getButton('[data-action="export"]')?.click()

    expect(downloadedName).toBe('notebook-2026-12-26-Участок_дороги.kml')
    expect(notify).toHaveBeenCalledWith('Файл сохранён')
    expect(getDialog()).toBeNull()

    dialog.teardown()
  })

  it('копирует координаты объекта и сообщает об успехе', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const dialog = createDialog()
    openDialog(dialog)
    await vi.waitFor(() => expect(getButton('[data-action="copy"]')).not.toBeNull())

    getButton('[data-action="copy"]')?.click()

    await vi.waitFor(() => expect(notify).toHaveBeenCalledWith('Координаты скопированы'))
    expect(writeText).toHaveBeenCalledWith('37.6, 55.7\n37.7, 55.8')
    expect(getDialog()).toBeNull()

    dialog.teardown()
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

    const dialog = createDialog()
    openDialog(dialog)

    await vi.waitFor(() => expect(getRadio('geojson')).not.toBeNull())
    expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ action: 'login' }))
    expect(downloads).toBe(2)

    dialog.teardown()
  })

  it('показывает ошибку входа с кнопкой «Войти»', async () => {
    sendMessage.mockImplementation((async (message: unknown) => {
      const action = (message as { action?: string }).action
      if (action === NOTEBOOK_EXPORT_ACTION) return { ok: false, code: 'AUTH_REQUIRED' }
      if (action === 'login') return { ok: false }
      return { ok: true }
    }) as never)

    const dialog = createDialog()
    openDialog(dialog)

    await vi.waitFor(() => expect(getButton('[data-action="login"]')).not.toBeNull())
    expect(getDialog()?.textContent).toContain('Войдите в Яндекс')
    expect(getButton('[data-action="login"]')?.textContent).toBe('Войти')

    dialog.teardown()
  })

  it('при нехватке доступа показывает «Разрешить доступ» и накладывает оверлей', async () => {
    sendMessage.mockImplementation((async (message: unknown) => {
      const action = (message as { action?: string }).action
      if (action === NOTEBOOK_EXPORT_ACTION) return { ok: false, code: 'PERMISSION_REQUIRED' }
      if (action === GET_YANDEX_PERMISSIONS_ACTION) return { granted: false }
      return { ok: true }
    }) as never)

    const dialog = createDialog()
    openDialog(dialog)

    await vi.waitFor(() => expect(getButton('[data-action="grant"]')).not.toBeNull())
    expect(getDialog()?.textContent).toContain('Нужен доступ к Яндекс.Диску')
    expect(getButton('[data-action="grant"]')?.textContent).toBe('Разрешить доступ')
    await vi.waitFor(() =>
      expect(document.getElementById(NOTEBOOK_EXPORT_PERMISSION_OVERLAY_ID)).not.toBeNull(),
    )

    dialog.teardown()
    expect(document.getElementById(NOTEBOOK_EXPORT_PERMISSION_OVERLAY_ID)).toBeNull()
  })

  it('закрывается по Escape и возвращает фокус на якорь', async () => {
    const dialog = createDialog()
    const anchor = createAnchor()
    dialog.open({ date: DATE, objectId: OBJECT_ID, title: OBJECT_TITLE }, anchor)
    await vi.waitFor(() => expect(getRadio('geojson')).not.toBeNull())

    expect(document.activeElement).toBe(getButton('[data-action="cancel"]'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(getDialog()).toBeNull()
    expect(document.activeElement).toBe(anchor)

    dialog.teardown()
  })

  it('закрывается по клику на фон и по кнопке «Отмена»', async () => {
    const dialog = createDialog()
    openDialog(dialog)
    await vi.waitFor(() => expect(getDialog()).not.toBeNull())

    getDialog()?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(getDialog()).toBeNull()

    openDialog(dialog)
    await vi.waitFor(() => expect(getButton('[data-action="cancel"]')).not.toBeNull())
    getButton('[data-action="cancel"]')?.click()
    expect(getDialog()).toBeNull()

    dialog.teardown()
  })
})
