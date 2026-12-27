import type { RefObject } from 'react'
import { useTranslate } from '@/hooks/useLocale'

type UploadActionsProps = {
  isUploading: boolean
  hasFiles: boolean
  hasInvalidFiles: boolean
  isDateValid: boolean
  uploadButtonText: string
  canCancel?: boolean
  chooseFileButtonRef: RefObject<HTMLButtonElement | null>
  onOpenFilePicker: () => void
  onCancelUpload: () => void
  onClearFiles: () => void
}

export const UploadActions = ({
  isUploading,
  hasFiles,
  hasInvalidFiles,
  isDateValid,
  uploadButtonText,
  canCancel = true,
  chooseFileButtonRef,
  onOpenFilePicker,
  onCancelUpload,
  onClearFiles,
}: UploadActionsProps) => {
  const t = useTranslate()

  return (
    <div className="upload-actions">
      {isUploading ? (
        <button
          type="button"
          className="submit-btn--outline upload-cancel-btn"
          disabled={!canCancel}
          onClick={onCancelUpload}
        >
          {t('upload.cancelUpload')}
        </button>
      ) : hasFiles ? (
        <>
          <button
            ref={chooseFileButtonRef}
            type="button"
            className="submit-btn--inline upload-files-add-btn"
            title={t('upload.addFiles')}
            aria-label={t('upload.addFiles')}
            onClick={onOpenFilePicker}
          >
            {t('upload.addFiles')}
          </button>
          <button
            type="submit"
            className="submit-btn--inline upload-submit-btn"
            disabled={hasInvalidFiles || !isDateValid}
          >
            {uploadButtonText}
          </button>
          <button
            type="button"
            className="submit-btn--outline upload-clear-btn"
            onClick={onClearFiles}
          >
            {t('upload.clearFiles')}
          </button>
        </>
      ) : null}
    </div>
  )
}
