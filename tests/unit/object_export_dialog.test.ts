// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTranslator } from '@/lib/i18n'
import { OBJECT_EXPORT_DIALOG_ID, ObjectExportDialog } from '@/lib/object_export'
import type { ObjectLoadResult } from '@/lib/object_export/source'

const OBJECT_ID = '120112715'
const OBJECT_TITLE = 'Участок дороги'

const buildResult = (): ObjectLoadResult => ({
  ok: true,
  object: {
    id: OBJECT_ID,
    title: OBJECT_TITLE,
    features: [
      {
        name: OBJECT_TITLE,
        categoryId: 'road',
        geometry: {
          type: 'LineString',
          coordinates: [
            [37.6, 55.7],
            [37.7, 55.8],
          ],
        },
      },
    ],
  },
})

const getDialog = (): HTMLElement | null => document.getElementById(OBJECT_EXPORT_DIALOG_ID)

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

describe('object_export: диалог экспорта объекта', () => {
  let notify: ReturnType<typeof vi.fn>
  let loadObject: ReturnType<typeof vi.fn>

  const createDialog = () =>
    new ObjectExportDialog({
      getTranslator: () => createTranslator('ru'),
      notify,
      loadObject: loadObject as never,
    })

  const openDialog = (dialog: ObjectExportDialog) => {
    dialog.open({ objectId: OBJECT_ID, title: OBJECT_TITLE }, createAnchor())
  }

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.body.replaceChildren()
    document.head.replaceChildren()
  })

  it('показывает загрузку объекта, затем заголовок, объект, форматы и кнопки', async () => {
    notify = vi.fn()
    loadObject = vi.fn(async () => buildResult())
    const dialog = createDialog()
    openDialog(dialog)

    expect(getDialog()?.querySelector('[role="dialog"]')).not.toBeNull()
    expect(getDialog()?.textContent).toContain('Экспорт объекта')
    expect(getDialog()?.textContent).toContain('Загрузка объекта…')
    expect(loadObject).toHaveBeenCalledWith({ objectId: OBJECT_ID, title: OBJECT_TITLE })

    await vi.waitFor(() => expect(getRadio('geojson')).not.toBeNull())
    expect(getDialog()?.textContent).toContain(`Объект: ${OBJECT_TITLE}`)
    expect(getRadio('geojson')?.checked).toBe(true)
    expect(getRadio('kml')?.value).toBe('kml')
    expect(getRadio('gpx')?.value).toBe('gpx')
    expect(getButton('[data-action="copy"]')).toBeNull()
    expect(getButton('[data-action="cancel"]')?.textContent).toBe('Отмена')
    expect(getButton('[data-action="export"]')?.textContent).toBe('Экспортировать')

    dialog.teardown()
  })

  it('сохраняет объект в выбранном формате и закрывает диалог', async () => {
    notify = vi.fn()
    loadObject = vi.fn(async () => buildResult())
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

    expect(downloadedName).toBe(`object-${OBJECT_ID}-Участок_дороги.kml`)
    expect(notify).toHaveBeenCalledWith('Файл сохранён')
    expect(getDialog()).toBeNull()

    dialog.teardown()
  })

  it('показывает «Объект не найден» и повторяет загрузку по кнопке', async () => {
    notify = vi.fn()
    loadObject = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, code: 'NOT_FOUND' })
      .mockResolvedValueOnce(buildResult())
    const dialog = createDialog()
    openDialog(dialog)

    await vi.waitFor(() => expect(getButton('[data-action="retry"]')).not.toBeNull())
    expect(getDialog()?.textContent).toContain('Объект не найден')

    getButton('[data-action="retry"]')?.click()
    await vi.waitFor(() => expect(getRadio('geojson')).not.toBeNull())
    expect(loadObject).toHaveBeenCalledTimes(2)

    dialog.teardown()
  })

  it('показывает отдельное сообщение, если у объекта нет геометрии', async () => {
    notify = vi.fn()
    loadObject = vi.fn(async () => ({ ok: false, code: 'NO_GEOMETRY' as const }))
    const dialog = createDialog()
    openDialog(dialog)

    await vi.waitFor(() => expect(getButton('[data-action="retry"]')).not.toBeNull())
    expect(getDialog()?.textContent).toContain('У объекта нет геометрии для экспорта')

    dialog.teardown()
  })

  it('показывает ошибку загрузки с кнопками «Отмена» и «Повторить»', async () => {
    notify = vi.fn()
    loadObject = vi.fn(async () => ({
      ok: false,
      code: 'HTTP_ERROR' as const,
      message: 'batch failed: HTTP 500',
    }))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const dialog = createDialog()
    openDialog(dialog)

    await vi.waitFor(() => expect(getButton('[data-action="retry"]')).not.toBeNull())
    expect(getDialog()?.textContent).toContain('Не удалось загрузить объект')
    expect(getButton('[data-action="cancel"]')?.textContent).toBe('Отмена')
    expect(getButton('[data-action="retry"]')?.textContent).toBe('Повторить')
    expect(warn).toHaveBeenCalledWith(
      '[yamapper] object export load failed:',
      'HTTP_ERROR',
      'batch failed: HTTP 500',
    )

    dialog.teardown()
  })

  it('без id объекта сразу показывает ошибку и не вызывает загрузчик', async () => {
    notify = vi.fn()
    loadObject = vi.fn(async () => buildResult())
    const dialog = createDialog()
    dialog.open({ title: OBJECT_TITLE })

    await vi.waitFor(() => expect(getButton('[data-action="retry"]')).not.toBeNull())
    expect(getDialog()?.textContent).toContain('Объект не найден')
    expect(loadObject).not.toHaveBeenCalled()

    dialog.teardown()
  })

  it('закрывается по Escape и возвращает фокус на якорь', async () => {
    notify = vi.fn()
    loadObject = vi.fn(async () => buildResult())
    const dialog = createDialog()
    const anchor = createAnchor()
    dialog.open({ objectId: OBJECT_ID, title: OBJECT_TITLE }, anchor)
    await vi.waitFor(() => expect(getRadio('geojson')).not.toBeNull())

    expect(document.activeElement).toBe(getButton('[data-action="cancel"]'))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(getDialog()).toBeNull()
    expect(document.activeElement).toBe(anchor)

    dialog.teardown()
  })

  it('закрывается по клику на фон и по кнопке «Отмена»', async () => {
    notify = vi.fn()
    loadObject = vi.fn(async () => buildResult())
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
