import { RefreshCw, RotateCcw } from 'lucide-react'
import { useTranslate } from '@/hooks/useLocale'

type UploadReportActionsProps = {
  undo: { isUndoing: boolean; onUndo: () => void } | null
  showRestoreAction: boolean
  showSignInAction: boolean
  showGrantAccessAction: boolean
  showReloadAction: boolean
  onRestoreFiles?: () => void
  onUploadMore?: () => void
  onRequireAuth?: () => void
  onGrantDiskAccess?: () => void
  onReloadMap?: () => void
}

/** Кнопки действий в отчёте о загрузке. */
export const UploadReportActions = ({
  undo,
  showRestoreAction,
  showSignInAction,
  showGrantAccessAction,
  showReloadAction,
  onRestoreFiles,
  onUploadMore,
  onRequireAuth,
  onGrantDiskAccess,
  onReloadMap,
}: UploadReportActionsProps) => {
  const t = useTranslate()

  const hasActions = Boolean(
    onUploadMore ||
      (showRestoreAction && onRestoreFiles) ||
      (showSignInAction && onRequireAuth) ||
      (showGrantAccessAction && onGrantDiskAccess) ||
      (showReloadAction && onReloadMap) ||
      undo,
  )

  if (!hasActions) return null

  return (
    <div className="upload-report-actions">
      {showRestoreAction && onRestoreFiles ? (
        <button
          type="button"
          className="submit-btn--inline upload-report-action"
          onClick={onRestoreFiles}
        >
          <RotateCcw size={14} aria-hidden />
          {t('upload.reportRestoreFiles')}
        </button>
      ) : null}
      {onUploadMore ? (
        <button
          type="button"
          className={
            showRestoreAction
              ? 'submit-btn--outline upload-report-action'
              : 'submit-btn--inline upload-report-action'
          }
          onClick={onUploadMore}
        >
          {t('upload.reportUploadMore')}
        </button>
      ) : null}
      {showSignInAction && onRequireAuth ? (
        <button
          type="button"
          className="submit-btn--inline upload-report-action"
          onClick={onRequireAuth}
        >
          {t('upload.reportSignInAgain')}
        </button>
      ) : null}
      {showGrantAccessAction && onGrantDiskAccess ? (
        <button
          type="button"
          className="submit-btn--inline upload-report-action"
          onClick={onGrantDiskAccess}
        >
          {t('upload.reportGrantDiskAccess')}
        </button>
      ) : null}
      {showReloadAction && onReloadMap ? (
        <button
          type="button"
          className="submit-btn--outline upload-report-action"
          onClick={onReloadMap}
        >
          <RefreshCw size={14} aria-hidden />
          {t('upload.reportReloadMap')}
        </button>
      ) : null}
      {undo ? (
        <button
          type="button"
          className="submit-btn--outline upload-undo-btn upload-report-undo"
          disabled={undo.isUndoing}
          onClick={undo.onUndo}
        >
          {undo.isUndoing ? t('upload.undoing') : t('upload.reportUndo')}
        </button>
      ) : null}
    </div>
  )
}
