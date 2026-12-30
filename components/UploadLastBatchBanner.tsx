import { useTranslate } from '@/hooks/useLocale'
import { formatDateDisplay, parseDateIso } from '@/lib/date_format'
import type { UploadBatchSummary } from '@/lib/upload_history'

type UploadLastBatchBannerProps = {
  lastBatch: UploadBatchSummary
  isUndoing: boolean
  onUndo: () => void
}

/** Предложение отменить последнюю загрузку, когда отчёт ещё не показан. */
export const UploadLastBatchBanner = ({
  lastBatch,
  isUndoing,
  onUndo,
}: UploadLastBatchBannerProps) => {
  const t = useTranslate()

  return (
    <div className="upload-undo">
      <p className="upload-undo-info">
        {t('upload.undoLastInfo', {
          date: lastBatch.date
            ? formatDateDisplay(parseDateIso(lastBatch.date) ?? new Date())
            : '—',
          files: lastBatch.files.length,
          objects: lastBatch.objectCount,
        })}
      </p>
      <button
        type="button"
        className="submit-btn--outline upload-undo-btn"
        disabled={isUndoing}
        onClick={onUndo}
      >
        {isUndoing ? t('upload.undoing') : t('upload.undoLast')}
      </button>
    </div>
  )
}
