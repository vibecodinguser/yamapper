import { useRef } from 'react'
import { useDialogFocusTrap } from '@/hooks/notes_panel/useDialogFocusTrap'
import { useLocale } from '@/hooks/useLocale'

/**
 * Подтверждение удаления заметок.
 *
 * Короткий вопрос и две кнопки справа — «Отменить» и «Удалить»,
 * где удаление акцентное, как `nk-button_view_action`.
 */
export const ConfirmDeleteDialog = ({
  message,
  onCancel,
  onConfirm,
}: {
  /** Что именно удаляем: одна заметка по имени или пачка по количеству. */
  message: string
  onCancel: () => void
  onConfirm: () => void
}) => {
  const { t } = useLocale()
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
        className="notes-panel__confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="nmap-notes-confirm-delete"
      >
        <p id="nmap-notes-confirm-delete" className="notes-panel__confirm-text">
          {message}
        </p>

        <div className="notes-panel__confirm-actions">
          <button
            ref={cancelRef}
            type="button"
            className="notes-panel__confirm-button"
            onClick={onCancel}
          >
            {t('notesPanel.cancelAction')}
          </button>
          <button
            type="button"
            className="notes-panel__confirm-button notes-panel__confirm-button--action"
            onClick={onConfirm}
          >
            {t('notesPanel.delete')}
          </button>
        </div>
      </div>
    </div>
  )
}
