import { getStoredGoToMenuEnabled } from '@/lib/go_to_settings'
import { getStoredSplitButtonEnabled } from '@/lib/go_to_split_button'
import { getStoredLayersButtonEnabled } from '@/lib/layers/storage'
import { getStoredNotesButtonEnabled } from '@/lib/notes_button'
import { getStoredNspdButtonEnabled } from '@/lib/nspd/nspd_button'

type GoToToolbarSettings = readonly [boolean, boolean, boolean, boolean, boolean]

/**
 * Загружает настройки тулбара Перейти (меню геосервисов, кнопка сплита,
 * кнопка заметок, кнопка НСПД, кнопка слоёв).
 */
export const loadGoToToolbarSettings = (): Promise<GoToToolbarSettings> => {
  const menuEnabledPromise = getStoredGoToMenuEnabled()
  const splitButtonEnabledPromise = getStoredSplitButtonEnabled()
  const notesButtonEnabledPromise = getStoredNotesButtonEnabled()
  const nspdButtonEnabledPromise = getStoredNspdButtonEnabled()
  const layersButtonEnabledPromise = getStoredLayersButtonEnabled()
  return Promise.all([
    menuEnabledPromise,
    splitButtonEnabledPromise,
    notesButtonEnabledPromise,
    nspdButtonEnabledPromise,
    layersButtonEnabledPromise,
  ])
}
