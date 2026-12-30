import { useRef, useState } from 'react'
import { useDialogFocusTrap } from '@/hooks/notes_panel/useDialogFocusTrap'
import { useLocale } from '@/hooks/useLocale'
import type { MessageKey } from '@/lib/i18n'
import type { NotesTransferFormat } from '@/lib/notes/transfer'

const FORMAT_LABEL_KEYS: Record<NotesTransferFormat, MessageKey> = {
  geojson: 'notesPanel.exportFormatGeoJson',
  kml: 'notesPanel.exportFormatKml',
  gpx: 'notesPanel.exportFormatGpx',
  csv: 'notesPanel.exportFormatCsv',
}

const FORMATS: readonly NotesTransferFormat[] = ['geojson', 'kml', 'gpx', 'csv']

/** Выбор формата выгрузки заметок. */
export const ExportNotesDialog = ({
  onCancel,
  onExport,
}: {
  onCancel: () => void
  onExport: (format: NotesTransferFormat) => void
}) => {
  const { t } = useLocale()
  const [format, setFormat] = useState<NotesTransferFormat>('geojson')
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const cancelRef = useRef<HTMLButtonElement | null>(null)

  useDialogFocusTrap({ dialogRef, initialFocusRef: cancelRef, onCancel })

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
        ref={dialogRef}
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

        <div className="notes-panel__dialog-actions">
          <button ref={cancelRef} type="button" className="notes-panel__button" onClick={onCancel}>
            {t('notesPanel.cancel')}
          </button>
          <button
            type="button"
            className="notes-panel__button notes-panel__button--primary"
            onClick={() => onExport(format)}
          >
            {t('notesPanel.exportAction')}
          </button>
        </div>
      </div>
    </div>
  )
}
