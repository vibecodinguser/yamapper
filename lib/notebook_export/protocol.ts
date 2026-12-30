export const NOTEBOOK_EXPORT_ACTION = 'downloadNotebookIndex' as const

export type NotebookIndexResponse =
  | { ok: true; data: unknown }
  | {
      ok: false
      code: 'AUTH_REQUIRED' | 'PERMISSION_REQUIRED' | 'INVALID_DATE' | 'NOT_FOUND' | 'FAILED'
      message?: string
    }
