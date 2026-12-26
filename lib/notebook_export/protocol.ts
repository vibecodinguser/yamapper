export const NOTEBOOK_EXPORT_ACTION = 'downloadNotebookIndex' as const

export const NOTEBOOK_EXPORT_POPUP_ID = 'nmapNotebookExportPopup'
export const NOTEBOOK_EXPORT_FIT_HEIGHT_MESSAGE = 'NOTEBOOK_EXPORT_FIT_HEIGHT' as const

export const NOTEBOOK_EXPORT_DATE_PARAM = 'notebookDate' as const
export const NOTEBOOK_EXPORT_OBJECT_ID_PARAM = 'objectId' as const
export const NOTEBOOK_EXPORT_TITLE_PARAM = 'title' as const

export type NotebookIndexResponse =
  | { ok: true; data: unknown }
  | {
      ok: false
      code: 'AUTH_REQUIRED' | 'PERMISSION_REQUIRED' | 'INVALID_DATE' | 'NOT_FOUND' | 'FAILED'
      message?: string
    }
