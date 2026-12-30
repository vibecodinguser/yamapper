import { useEffect, useMemo, useRef } from 'react'
import { useLocale } from '@/hooks/useLocale'
import { kindLabelKey } from '@/lib/notes/panel/labels'
import {
  NOTES_TRANSFER_ACCEPT,
  type NotesImportReport,
  type ParsedNotesFile,
} from '@/lib/notes/transfer'

/** Предпросмотр импорта: выбор файла, отметки объектов и отчёт о конфликтах. */
export const ImportNotesDialog = ({
  fileName,
  parsed,
  selectedKeys,
  conflictsByKey,
  report,
  error,
  importing,
  onChooseFile,
  onToggle,
  onSelectAll,
  onCancel,
  onConfirm,
}: {
  fileName: string | null
  parsed: ParsedNotesFile | null
  selectedKeys: readonly string[]
  conflictsByKey: Record<string, boolean>
  report: NotesImportReport | null
  error: string | null
  importing: boolean
  onChooseFile: (file: File) => void
  onToggle: (key: string, checked: boolean) => void
  onSelectAll: (selected: boolean) => void
  onCancel: () => void
  onConfirm: () => void
}) => {
  const { t } = useLocale()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys])

  useEffect(() => {
    cancelRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

  const total = parsed?.items.length ?? 0
  const selectedCount = selectedKeys.length
  const warningCount = parsed?.warnings.length ?? 0

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: клик по фону — привычное закрытие; Esc работает всегда
    <div
      className="notes-panel__dialog-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        className="notes-panel__dialog notes-panel__dialog--transfer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nmap-notes-import-title"
      >
        <h2 id="nmap-notes-import-title" className="notes-panel__dialog-title">
          {t('notesPanel.importTitle')}
        </h2>

        <input
          ref={fileInputRef}
          className="notes-panel__visually-hidden"
          type="file"
          accept={NOTES_TRANSFER_ACCEPT}
          aria-label={t('notesPanel.importChooseFile')}
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) onChooseFile(file)
            event.target.value = ''
          }}
        />

        {!parsed ? (
          <div className="notes-panel__transfer-pick">
            <p className="notes-panel__dialog-text">{t('notesPanel.importFileHint')}</p>
            {error && (
              <p className="notes-panel__transfer-error" role="alert">
                {error}
              </p>
            )}
            <div className="notes-panel__dialog-actions">
              <button
                ref={cancelRef}
                type="button"
                className="notes-panel__button"
                onClick={onCancel}
              >
                {t('notesPanel.cancel')}
              </button>
              <button
                type="button"
                className="notes-panel__button notes-panel__button--primary"
                onClick={() => fileInputRef.current?.click()}
              >
                {t('notesPanel.importChooseFile')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="notes-panel__dialog-text">
              {fileName}: {t('notesPanel.importSelectedCount', { count: selectedCount, total })}
            </p>

            <div className="notes-panel__transfer-controls">
              <button
                type="button"
                className="notes-panel__link-button"
                disabled={importing || selectedCount === total}
                onClick={() => onSelectAll(true)}
              >
                {t('notesPanel.importSelectAll')}
              </button>
              <button
                type="button"
                className="notes-panel__link-button"
                disabled={importing || selectedCount === 0}
                onClick={() => onSelectAll(false)}
              >
                {t('notesPanel.importClearSelection')}
              </button>
            </div>

            <ul className="notes-panel__transfer-list">
              {parsed.items.map((candidate) => {
                const kindLabel = t(kindLabelKey(candidate.kind))
                const name = candidate.name.trim() || kindLabel
                const checked = selectedSet.has(candidate.key)
                const conflict = conflictsByKey[candidate.key] === true
                return (
                  <li key={candidate.key} className="notes-panel__transfer-list-item">
                    <label className="notes-panel__transfer-item">
                      <span className="notes-panel__check">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={importing}
                          onChange={(event) => onToggle(candidate.key, event.target.checked)}
                        />
                      </span>
                      <span className="notes-panel__transfer-item-main">
                        <span className="notes-panel__transfer-item-name">{name}</span>
                        <span className="notes-panel__transfer-item-meta">
                          {kindLabel}
                          {candidate.groupName ? ` · ${candidate.groupName}` : ''}
                        </span>
                      </span>
                    </label>
                    {conflict && (
                      <span
                        className="notes-panel__transfer-badge"
                        title={t('notesPanel.importConflictBadge')}
                      >
                        {t('notesPanel.importConflictBadge')}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>

            <div className="notes-panel__transfer-summary">
              {report && report.groupsCreated > 0 && (
                <span>{t('notesPanel.importGroupsCreated', { count: report.groupsCreated })}</span>
              )}
              {report && report.groupsReused > 0 && (
                <span>{t('notesPanel.importGroupsReused', { count: report.groupsReused })}</span>
              )}
              {report && report.noteIdConflicts > 0 && (
                <span className="notes-panel__transfer-warning">
                  {t('notesPanel.importIdConflicts', { count: report.noteIdConflicts })}
                </span>
              )}
              {report && report.groupIdConflicts > 0 && (
                <span className="notes-panel__transfer-warning">
                  {t('notesPanel.importGroupIdConflicts', { count: report.groupIdConflicts })}
                </span>
              )}
              {warningCount > 0 && (
                <span className="notes-panel__transfer-warning">
                  {t('notesPanel.importWarnings', { count: warningCount })}
                </span>
              )}
            </div>

            {error && (
              <p className="notes-panel__transfer-error" role="alert">
                {error}
              </p>
            )}

            <div className="notes-panel__dialog-actions">
              <button
                ref={cancelRef}
                type="button"
                className="notes-panel__button"
                disabled={importing}
                onClick={onCancel}
              >
                {t('notesPanel.cancel')}
              </button>
              <button
                type="button"
                className="notes-panel__button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
              >
                {t('notesPanel.importChooseFile')}
              </button>
              <button
                type="button"
                className="notes-panel__button notes-panel__button--primary"
                disabled={importing || selectedCount === 0}
                onClick={onConfirm}
              >
                {t('notesPanel.importAction')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
