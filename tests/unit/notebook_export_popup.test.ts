// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import {
  isNotebookExportPopupOpen,
  teardownNotebookExportPopup,
  toggleNotebookExportPopup,
} from '@/lib/notebook_export/popup'
import { NOTEBOOK_EXPORT_POPUP_ID } from '@/lib/notebook_export/protocol'

const mountButton = (): HTMLButtonElement => {
  const button = document.createElement('button')
  button.setAttribute('aria-label', 'Экспорт из Блокнота')
  document.body.appendChild(button)
  return button
}

beforeEach(() => {
  vi.spyOn(browser.runtime, 'getURL').mockReturnValue('https://extension.test/notebook-export.html')
})

afterEach(() => {
  teardownNotebookExportPopup()
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('notebook export popup', () => {
  it('открывает iframe с датой и выбранным объектом в параметрах', () => {
    const button = mountButton()
    toggleNotebookExportPopup(button, {
      date: '2026-12-26',
      objectId: 'obj-1',
      title: 'Квартал',
    })

    const popup = document.getElementById(NOTEBOOK_EXPORT_POPUP_ID)
    const iframe = popup?.querySelector('iframe')
    expect(popup?.classList.contains('yamapper-notebook-export-popup')).toBe(true)
    expect(popup?.classList.contains('yamapper-popup--visible')).toBe(true)
    expect(iframe?.getAttribute('title')).toBe('Экспорт из Блокнота')

    const url = new URL(iframe?.src ?? '')
    expect(url.pathname).toBe('/notebook-export.html')
    expect(url.searchParams.get('notebookDate')).toBe('2026-12-26')
    expect(url.searchParams.get('objectId')).toBe('obj-1')
    expect(url.searchParams.get('title')).toBe('Квартал')
    expect(isNotebookExportPopupOpen()).toBe(true)
    expect(button.getAttribute('aria-expanded')).toBe('true')
  })

  it('закрывает popup повторным нажатием', () => {
    const button = mountButton()
    toggleNotebookExportPopup(button, { date: '2026-12-26' })
    toggleNotebookExportPopup(button, { date: '2026-12-26' })

    expect(document.getElementById(NOTEBOOK_EXPORT_POPUP_ID)).toBeNull()
    expect(isNotebookExportPopupOpen()).toBe(false)
    expect(button.getAttribute('aria-expanded')).toBe('false')
  })
})
