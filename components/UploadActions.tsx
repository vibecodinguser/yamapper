import { useTranslate } from '@/hooks/useLocale'

type UploadActionsProps = {
  isUploading: boolean
  hasFiles: boolean
  hasInvalidFiles: boolean
  isDateValid: boolean
  uploadButtonText: string
  onCancelUpload: () => void
  onClearFiles: () => void
}

export const UploadActions = ({
  isUploading,
  hasFiles,
  hasInvalidFiles,
  isDateValid,
  uploadButtonText,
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
          onClick={onCancelUpload}
        >
          {t('upload.cancelUpload')}
        </button>
      ) : (
        <>
          {hasFiles ? (
            <button
              type="submit"
              className="submit-btn--inline upload-submit-btn"
              disabled={hasInvalidFiles || !isDateValid}
            >
              {uploadButtonText}
            </button>
          ) : null}
          <button
            type="button"
            className="submit-btn--outline upload-clear-btn"
            onClick={onClearFiles}
          >
            {t('upload.clearFiles')}
          </button>
        </>
      )}
    </div>
  )
}
