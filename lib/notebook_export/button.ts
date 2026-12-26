import { browser } from 'wxt/browser'
import { markNmapOwned } from '@/lib/go_to/ownership'
import { parseStaticSvg } from '@/lib/parse_static_svg'

export const NOTEBOOK_EXPORT_BUTTON_ID = 'nmapNotebookExportButton'
export const NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY = 'notebook_export_button_enabled'

export const NOTEBOOK_EXPORT_BUTTON_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'

const NOTEBOOK_EXPORT_BUTTON_CLASS =
  'yamapper-goto-btn yamapper-notebook-export-btn nk-button nk-button_type_link nk-button_theme_air nk-button_size_xl nk-button_view_dark nk-map-region-view__button nk-map-region-view__button_id_goto'

export const createNotebookExportButton = (ariaLabel = ''): HTMLButtonElement => {
  const button = document.createElement('button')
  button.type = 'button'
  button.id = NOTEBOOK_EXPORT_BUTTON_ID
  button.setAttribute('aria-expanded', 'false')
  if (ariaLabel) {
    button.setAttribute('aria-label', ariaLabel)
  }
  button.className = NOTEBOOK_EXPORT_BUTTON_CLASS

  const iconHost = document.createElement('span')
  iconHost.className = 'nk-icon nk-icon_align_auto yamapper-goto-icon'
  iconHost.appendChild(parseStaticSvg(NOTEBOOK_EXPORT_BUTTON_ICON_SVG))
  button.appendChild(iconHost)
  return markNmapOwned(button)
}

/** Включена ли кнопка экспорта. По умолчанию выключена. */
export const getStoredNotebookExportButtonEnabled = async (): Promise<boolean> => {
  const stored = await browser.storage.local.get(NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY)
  const value = stored[NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY]
  return value === undefined ? false : Boolean(value)
}

export const setStoredNotebookExportButtonEnabled = async (enabled: boolean): Promise<void> => {
  await browser.storage.local.set({ [NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY]: enabled })
}
