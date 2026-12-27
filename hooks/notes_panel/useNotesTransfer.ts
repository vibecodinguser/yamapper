import { useCallback, useMemo, useState } from 'react'
import { useLocale } from '@/hooks/useLocale'
import type { MessageKey } from '@/lib/i18n'
import { downloadTextFile } from '@/lib/notebook_export/download'
import { selectGeometries } from '@/lib/notes/panel/selectors'
import { NOTES_IMPORT_ACTION, type NotesSnapshot } from '@/lib/notes/protocol'
import {
  buildNotesExportFileName,
  exportNotesToText,
  type ImportErrorCode,
  NOTES_TRANSFER_MIME_TYPES,
  type NotesTransferFormat,
  type ParsedNotesFile,
  parseNotesTransferFile,
  planNotesImport,
} from '@/lib/notes/transfer'
import type { NotesPanelStore } from './useNotesPanelState'
import type { NotesWrites } from './useNotesWrites'

const PREVIEW_NOW = '2000-01-01T00:00:00.000Z'
const PREVIEW_TODAY = '01-01-2000'

const importErrorKey = (code: ImportErrorCode): MessageKey => {
  switch (code) {
    case 'UNSUPPORTED_FORMAT':
      return 'notesPanel.importErrorUnsupportedFormat'
    case 'INVALID_GEOJSON':
      return 'notesPanel.importErrorInvalidGeoJson'
    case 'INVALID_XML':
      return 'notesPanel.importErrorInvalidXml'
    case 'CSV_HEADER':
      return 'notesPanel.importErrorCsvHeader'
    default:
      return 'notesPanel.importErrorNoObjects'
  }
}

const buildPreviewPlan = (
  file: ParsedNotesFile,
  snapshot: Pick<NotesSnapshot, 'manifest'>,
  selectedKeys?: ReadonlySet<string>,
) => {
  let counter = 0
  return planNotesImport({
    file,
    snapshot,
    selectedKeys,
    now: PREVIEW_NOW,
    today: PREVIEW_TODAY,
    newId: () => `import-preview-${++counter}`,
  })
}

export const useNotesTransfer = (
  { state, dispatch }: NotesPanelStore,
  { enqueueSaveMessage }: NotesWrites,
) => {
  const { t } = useLocale()
  const [importOpen, setImportOpen] = useState(false)
  const [importData, setImportData] = useState<{
    fileName: string
    parsed: ParsedNotesFile
  } | null>(null)
  const [importSelected, setImportSelected] = useState<string[]>([])
  const [importError, setImportError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

  const allPreviewPlan = useMemo(() => {
    if (!importData || !state.snapshot) return null
    return buildPreviewPlan(importData.parsed, state.snapshot)
  }, [importData, state.snapshot])

  const selectedKeys = useMemo(() => new Set(importSelected), [importSelected])
  const selectedPreviewPlan = useMemo(() => {
    if (!importData || !state.snapshot) return null
    return buildPreviewPlan(importData.parsed, state.snapshot, selectedKeys)
  }, [importData, state.snapshot, selectedKeys])

  const openImport = useCallback(() => {
    setImportOpen(true)
    setImportData(null)
    setImportSelected([])
    setImportError(null)
  }, [])

  const closeImport = useCallback(() => {
    if (importing) return
    setImportOpen(false)
    setImportData(null)
    setImportSelected([])
    setImportError(null)
  }, [importing])

  const loadImportFile = useCallback(
    async (file: File) => {
      setImportError(null)
      try {
        const text = await file.text()
        const result = parseNotesTransferFile({ fileName: file.name, text })
        if (!result.ok) {
          setImportData(null)
          setImportSelected([])
          setImportError(t(importErrorKey(result.error)))
          return
        }
        if (result.value.items.length === 0) {
          setImportData(null)
          setImportSelected([])
          setImportError(t('notesPanel.importErrorNoObjects'))
          return
        }
        setImportData({ fileName: file.name, parsed: result.value })
        setImportSelected(result.value.items.map((item) => item.key))
      } catch {
        setImportData(null)
        setImportSelected([])
        setImportError(t('notesPanel.importErrorRead'))
      }
    },
    [t],
  )

  const toggleImportKey = useCallback((key: string, checked: boolean) => {
    setImportSelected((previous) => {
      if (checked) return previous.includes(key) ? previous : [...previous, key]
      return previous.filter((item) => item !== key)
    })
  }, [])

  const selectAllImport = useCallback(
    (selected: boolean) => {
      if (!importData) {
        setImportSelected([])
        return
      }
      setImportSelected(selected ? importData.parsed.items.map((item) => item.key) : [])
    },
    [importData],
  )

  const confirmImport = useCallback(() => {
    if (!state.snapshot || !importData || importing) return
    const plan = planNotesImport({
      file: importData.parsed,
      snapshot: state.snapshot,
      selectedKeys: new Set(importSelected),
      now: new Date().toISOString(),
      newId: () => crypto.randomUUID(),
    })
    if (plan.notes.length === 0) {
      setImportError(t('notesPanel.importNothingSelected'))
      return
    }

    setImportError(null)
    setImporting(true)
    enqueueSaveMessage(
      {
        action: NOTES_IMPORT_ACTION,
        groups: plan.groups,
        notes: plan.notes,
      },
      {
        onSuccess: (response) => {
          setImporting(false)
          if (!response.ok) {
            setImportError(t('notesPanel.importErrorFailed'))
            return
          }
          dispatch({ type: 'patchApplied', patch: response.patch })
          dispatch({ type: 'errorChanged', error: null })
          setImportOpen(false)
          setImportData(null)
          setImportSelected([])
          setImportError(null)
        },
        onError: () => {
          setImporting(false)
          setImportError(t('notesPanel.importErrorFailed'))
        },
      },
    )
  }, [state.snapshot, importData, importing, importSelected, t, enqueueSaveMessage, dispatch])

  const exportNotes = useCallback(
    (format: NotesTransferFormat, scope: 'all' | 'selected') => {
      const snapshot = state.snapshot
      if (!snapshot) return false
      const text = exportNotesToText({
        notes: snapshot.manifest.notes,
        groups: snapshot.manifest.groups,
        geometries: selectGeometries(state),
        format,
        noteIds: scope === 'selected' ? state.checkedIds : undefined,
      })
      if (!text) {
        dispatch({ type: 'errorChanged', error: t('notesPanel.exportEmpty') })
        return false
      }
      dispatch({ type: 'errorChanged', error: null })
      downloadTextFile({
        fileName: buildNotesExportFileName(format),
        content: text,
        mimeType: NOTES_TRANSFER_MIME_TYPES[format],
      })
      return true
    },
    [state, dispatch, t],
  )

  return {
    importOpen,
    importFileName: importData?.fileName ?? null,
    importParsed: importData?.parsed ?? null,
    importSelectedKeys: importSelected,
    importError,
    importing,
    importPreview: importData
      ? {
          conflictsByKey: allPreviewPlan?.conflictsByKey ?? {},
          report: selectedPreviewPlan?.report ?? null,
        }
      : null,
    exportInfo: {
      allCount: state.snapshot?.manifest.notes.length ?? 0,
      selectedCount: state.checkedIds.length,
    },
    openImport,
    closeImport,
    loadImportFile,
    toggleImportKey,
    selectAllImport,
    confirmImport,
    exportNotes,
  }
}

export type NotesTransfer = ReturnType<typeof useNotesTransfer>
