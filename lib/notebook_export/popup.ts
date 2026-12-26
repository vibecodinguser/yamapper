import { GO_TO_POPUP_VISIBLE_CLASS } from '@/lib/go_to_styles'
import { createMapIframePopup } from '@/lib/map_iframe_popup'
import {
  NOTEBOOK_EXPORT_DATE_PARAM,
  NOTEBOOK_EXPORT_FIT_HEIGHT_MESSAGE,
  NOTEBOOK_EXPORT_OBJECT_ID_PARAM,
  NOTEBOOK_EXPORT_POPUP_ID,
  NOTEBOOK_EXPORT_TITLE_PARAM,
} from './protocol'

export type NotebookExportPopupParams = {
  date?: string | null
  objectId?: string | null
  title?: string | null
}

const popup = createMapIframePopup({
  popupId: NOTEBOOK_EXPORT_POPUP_ID,
  pagePath: '/notebook-export.html',
  popupClassName: `yamapper-popup ${GO_TO_POPUP_VISIBLE_CLASS} yamapper-notebook-export-popup`,
  contentClassName: 'yamapper-notebook-export-popup__content',
  iframeClassName: 'yamapper-notebook-export-popup__iframe',
  fitHeightMessage: NOTEBOOK_EXPORT_FIT_HEIGHT_MESSAGE,
})

export const isNotebookExportPopupOpen = popup.isOpen
export const closeNotebookExportPopup = popup.close
export const teardownNotebookExportPopup = popup.teardown

export const toggleNotebookExportPopup = (
  button: HTMLElement,
  params: NotebookExportPopupParams = {},
): void => {
  popup.toggle(button, {
    [NOTEBOOK_EXPORT_DATE_PARAM]: params.date ?? undefined,
    [NOTEBOOK_EXPORT_OBJECT_ID_PARAM]: params.objectId ?? undefined,
    [NOTEBOOK_EXPORT_TITLE_PARAM]: params.title ?? undefined,
  })
}
