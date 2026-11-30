/**
 * Настройка «не закрывать вкладку НСПД после выгрузки».
 *
 * Живёт в `storage.local` расширения: плавающий виджет на `nspd.gov.ru` —
 * content script, у него есть доступ к хранилищу. По умолчанию вкладка
 * закрывается, как и раньше: пользователь ставит галочку только тогда, когда
 * хочет остаться на портале НСПД после сохранения полигона.
 */
import { browser } from 'wxt/browser'

export const NSPD_KEEP_TAB_OPEN_STORAGE_KEY = 'nspd_keep_tab_open'

/** Текущее значение галочки; `false`, если пользователь её никогда не ставил. */
export const readKeepNspdTabOpen = async (): Promise<boolean> => {
  const stored = await browser.storage.local.get(NSPD_KEEP_TAB_OPEN_STORAGE_KEY)
  return stored[NSPD_KEEP_TAB_OPEN_STORAGE_KEY] === true
}

export const setKeepNspdTabOpen = async (keepTabOpen: boolean): Promise<void> => {
  await browser.storage.local.set({ [NSPD_KEEP_TAB_OPEN_STORAGE_KEY]: keepTabOpen })
}
