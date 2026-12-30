import { useEffect, useRef, useState } from 'react'
import { useLocale } from '@/hooks/useLocale'
import type { MessageKey } from '@/lib/i18n'
import type { NotesTransferFormat } from '@/lib/notes/transfer'

export type NotesExportScope = 'all' | 'selected'

const FORMAT_LABEL_KEYS: Record<NotesTransferFormat, MessageKey> = {
  geojson: 'notesPanel.exportFormatGeoJson',
  kml: 'notesPanel.exportFormatKml',
  gpx: 'notesPanel.exportFormatGpx',
  csv: 'notesPanel.exportFormatCsv',
}

const FORMATS: readonly NotesTransferFormat[] = ['geojson', 'kml', 'gpx', 'csv']

/** Выбор формата и объёма выгрузки заметок. */
export const ExportNotesDialog = ({
  allCount,
  selectedCount,
  initialScope = 'all',
  onCancel,
  onExport,
}: {
  allCount: number
  selectedCount: number
  initialScope?: NotesExportScope
  onCancel: () => void
  onExport: (format: NotesTransferFormat, scope: NotesExportScope) => void
}) => {
  const { t } = useLocale()
  const [format, setFormat] = useState<NotesTransferFormat>('geojson')
  const [scope, setScope] = useState<NotesExportScope>(
    initialScope === 'selected' && selectedCount > 0 ? 'selected' : 'all',
  )
  const cancelRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    cancelRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onCancel])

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
        aria-labelledby="nmap-notes-export-title"
      >
        <h2 id="nmap-notes-export-title" className="notes-panel__dialog-title">
          {t('notesPanel.exportTitle')}
        </h2>

        <fieldset>
          <legend className="notes-panel__transfer-legend">{t('notesPanel.exportFormat')}</legend>
          <div className="notes-panel__transfer-options">
            {FORMATS.map((value) => (
              <label key={value} className="notes-panel__transfer-radio">
                <span className="notes-panel__check">
                  <input
                    type="radio"
                    name="notes-export-format"
                    value={value}
                    checked={format === value}
                    onChange={() => setFormat(value)}
                  />
                </span>
                <span>{t(FORMAT_LABEL_KEYS[value])}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {format === 'csv' && (
          <p className="notes-panel__transfer-hint">{t('notesPanel.exportCsvHint')}</p>
        )}

        <fieldset>
          <legend className="notes-panel__transfer-legend">{t('notesPanel.exportScope')}</legend>
          <div className="notes-panel__transfer-options">
            <label className="notes-panel__transfer-radio">
              <span className="notes-panel__check">
                <input
                  type="radio"
                  name="notes-export-scope"
                  value="all"
                  checked={scope === 'all'}
                  onChange={() => setScope('all')}
                />
              </span>
              <span>{t('notesPanel.exportAll', { count: allCount })}</span>
            </label>
            {selectedCount > 0 && (
              <label className="notes-panel__transfer-radio">
                <span className="notes-panel__check">
                  <input
                    type="radio"
                    name="notes-export-scope"
                    value="selected"
                    checked={scope === 'selected'}
                    onChange={() => setScope('selected')}
                  />
                </span>
                <span>{t('notesPanel.exportSelected', { count: selectedCount })}</span>
              </label>
            )}
          </div>
        </fieldset>

        <div className="notes-panel__dialog-actions">
          <button ref={cancelRef} type="button" className="notes-panel__button" onClick={onCancel}>
            {t('notesPanel.cancel')}
          </button>
          <button
            type="button"
            className="notes-panel__button notes-panel__button--primary"
            onClick={() => onExport(format, scope)}
          >
            {t('notesPanel.exportAction')}
          </button>
        </div>
      </div>
    </div>
  )
}
