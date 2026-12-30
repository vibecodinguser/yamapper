import {
  CircleAlert,
  CircleCheck,
  CircleX,
  Info,
  type LucideIcon,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { useLocale } from '@/hooks/useLocale'
import { formatDateDisplay, parseDateIso } from '@/lib/date_format'
import type { TranslateFn } from '@/lib/i18n'
import { AUTH_REQUIRED, PERMISSION_REQUIRED } from '@/lib/notes/storage/errors'
import type { UploadBatchSummary } from '@/lib/upload_history'
import type { UploadFileResult, UploadStatus } from '@/lib/upload_logs'

type ReportOutcome = 'success' | 'partial' | 'error' | 'info'

const COLLAPSE_SUCCESS_LIST_THRESHOLD = 4

type UploadReportProps = {
  status: UploadStatus
  /**
   * Файлы, которые остались в списке выбранных: их ошибки показаны в карточках
   * файлов, в отчёте они не повторяются.
   */
  hiddenFileNames?: readonly string[]
  /** Откат партии из отчёта; без него кнопки отмены в карточке нет. */
  undo?: { isUndoing: boolean; onUndo: () => void } | null
  /** Возврат к выбору новых файлов из экрана результата. */
  onUploadMore?: () => void
  /** Скрытие сводки (например, когда отчёт показан над формой). */
  onDismiss?: () => void
  /** Ручное обновление редактора НЯК, если автообновление после загрузки выключено. */
  onReloadMap?: () => void
  /** Возврат файлов откаченной партии обратно в форму (например, чтобы сменить дату). */
  onRestoreFiles?: () => void
  /** Повторный вход при ошибке `AUTH_REQUIRED`. */
  onRequireAuth?: () => void
  /** Запрос прав на Яндекс.Диск при ошибке `PERMISSION_REQUIRED`. */
  onGrantDiskAccess?: () => void
}

const OUTCOME_ICONS: Record<ReportOutcome, LucideIcon> = {
  success: CircleCheck,
  partial: CircleAlert,
  error: CircleX,
  info: Info,
}

const getOutcome = (status: UploadStatus): ReportOutcome => {
  if (status.level === 'info') return 'info'
  if (status.level === 'error') return 'error'
  return status.fileResults?.some((result) => !result.ok) ? 'partial' : 'success'
}

const getTitle = (status: UploadStatus, outcome: ReportOutcome, t: TranslateFn): string => {
  if (status.kind === 'undo') {
    return outcome === 'success' ? t('upload.reportTitleUndo') : status.message
  }
  if (outcome === 'info') return status.message
  if (outcome === 'error') return t('upload.reportTitleError')
  if (outcome === 'partial') return t('upload.reportTitlePartial')
  return t('upload.reportTitleSuccess')
}

const formatBatchDate = (batch: UploadBatchSummary): string => {
  if (!batch.date) return '—'
  const parsed = parseDateIso(batch.date)
  return parsed ? formatDateDisplay(parsed) : batch.date
}

const capitalizeFirst = (value: string): string =>
  value.length > 0 ? value[0].toUpperCase() + value.slice(1) : value

const getUndoSubtitle = ({
  status,
  title,
  numberFormat,
  t,
}: {
  status: UploadStatus
  title: string
  numberFormat: Intl.NumberFormat
  t: TranslateFn
}): string | null => {
  let detail: string | null = null
  if (status.removedCount !== undefined) {
    detail = t('upload.reportUndoRemoved', { count: numberFormat.format(status.removedCount) })
  } else if (status.message !== title) {
    const prefix = `${title}:`
    const trimmed = status.message.startsWith(prefix)
      ? status.message.slice(prefix.length).trim()
      : status.message.trim()
    detail = trimmed ? capitalizeFirst(trimmed) : null
  }
  const datePart = status.batch?.date ? formatBatchDate(status.batch) : null
  const parts = [detail, datePart].filter((part): part is string => Boolean(part))
  return parts.length > 0 ? parts.join(' · ') : null
}

const FileResultsList = ({
  results,
  ariaLabel,
}: {
  results: readonly UploadFileResult[]
  ariaLabel: string
}) => (
  <ul className="upload-file-results" aria-label={ariaLabel}>
    {results.map((result) => {
      const ResultIcon = result.ok ? CircleCheck : CircleX
      return (
        <li
          className={
            result.ok
              ? 'upload-file-result upload-file-result--success'
              : 'upload-file-result upload-file-result--error'
          }
          key={`${result.name}:${result.ok ? 'ok' : 'error'}`}
        >
          <ResultIcon className="upload-file-result-icon" aria-hidden />
          <span className="upload-file-result-body">
            <span className="upload-file-result-name" title={result.name}>
              {result.name}
            </span>
            {!result.ok && result.message ? (
              <span className="upload-file-result-message">{result.message}</span>
            ) : null}
          </span>
        </li>
      )
    })}
  </ul>
)

/** Итог загрузки: что получилось, сколько записано в Блокнот и что делать дальше. */
export const UploadReport = ({
  status,
  hiddenFileNames = [],
  undo = null,
  onUploadMore,
  onDismiss,
  onReloadMap,
  onRestoreFiles,
  onRequireAuth,
  onGrantDiskAccess,
}: UploadReportProps) => {
  const { t, locale } = useLocale()
  const titleId = useId()
  const sectionRef = useRef<HTMLElement>(null)
  const outcome = getOutcome(status)
  const Icon = OUTCOME_ICONS[outcome]
  const title = getTitle(status, outcome, t)
  const batch = status.kind === 'undo' ? undefined : status.batch
  const numberFormat = new Intl.NumberFormat(locale)

  useEffect(
    function focusReportOnStatusChange(): void {
      const element = sectionRef.current
      if (!element) return
      element.focus({ preventScroll: true })
      if (typeof element.scrollIntoView === 'function') {
        element.scrollIntoView({ block: 'nearest' })
      }
    },
    [status],
  )

  const subtitleMessage =
    status.kind === 'undo' && outcome === 'success'
      ? getUndoSubtitle({ status, title, numberFormat, t })
      : status.message !== title && !(outcome === 'success' && batch)
        ? status.message
        : null

  const hidden = new Set(hiddenFileNames)
  const allResults = status.fileResults ?? []
  const visibleResults = allResults.filter((result) => !hidden.has(result.name))
  const failedResults = visibleResults.filter((result) => !result.ok)
  const successResults = visibleResults.filter((result) => result.ok)
  const singleSuccessFile =
    outcome === 'success' && failedResults.length === 0 && successResults.length === 1
      ? successResults[0]
      : null
  const collapseSuccessList =
    !singleSuccessFile && successResults.length >= COLLAPSE_SUCCESS_LIST_THRESHOLD

  const hasFailedInList =
    status.kind !== 'undo' &&
    outcome !== 'info' &&
    allResults.some((result) => !result.ok && hidden.has(result.name))

  let filesValue: string | null = null
  if (batch) {
    const uploaded = batch.files.length
    const total = Math.max(allResults.length, uploaded)
    filesValue =
      total > uploaded
        ? t('upload.reportFilesOfTotal', { uploaded, total })
        : numberFormat.format(uploaded)
  }

  const appendedNote =
    status.appendedToExistingDate && batch
      ? t('upload.reportAppendedNote', { date: formatBatchDate(batch) })
      : null

  const geometryParts: string[] = []
  if ((outcome === 'success' || outcome === 'partial') && status.geometrySummary) {
    if (status.geometrySummary.splitCount > 0) {
      geometryParts.push(
        t('upload.reportGeometrySplit', {
          count: numberFormat.format(status.geometrySummary.splitCount),
        }),
      )
    }
    if (status.geometrySummary.blockedCount > 0) {
      geometryParts.push(
        t('upload.reportGeometryBlocked', {
          count: numberFormat.format(status.geometrySummary.blockedCount),
        }),
      )
    }
  }
  const geometryNote = geometryParts.length > 0 ? geometryParts.join(' · ') : null

  const showReloadAction =
    Boolean(onReloadMap) &&
    (outcome === 'success' || outcome === 'partial') &&
    (Boolean(batch) || status.kind === 'undo')
  const showRestoreAction =
    status.kind === 'undo' && outcome === 'success' && Boolean(onRestoreFiles)
  const showSignInAction =
    outcome === 'error' && status.code === AUTH_REQUIRED && Boolean(onRequireAuth)
  const showGrantAccessAction =
    outcome === 'error' && status.code === PERMISSION_REQUIRED && Boolean(onGrantDiskAccess)

  const hasActions = Boolean(
    onUploadMore ||
      showRestoreAction ||
      showReloadAction ||
      showSignInAction ||
      showGrantAccessAction ||
      undo,
  )

  return (
    <section
      ref={sectionRef}
      className={`upload-report upload-report--${outcome}`}
      aria-labelledby={titleId}
      aria-live="polite"
      tabIndex={-1}
    >
      <div className="upload-report-header">
        <Icon className="upload-report-icon" aria-hidden />
        <div className="upload-report-heading">
          <p className="upload-report-title" id={titleId}>
            {title}
          </p>
          {singleSuccessFile ? (
            <p className="upload-report-single-file" title={singleSuccessFile.name}>
              {singleSuccessFile.name}
            </p>
          ) : null}
          {subtitleMessage ? <p className="upload-report-message">{subtitleMessage}</p> : null}
        </div>
        {onDismiss ? (
          <button
            type="button"
            className="upload-report-dismiss"
            aria-label={t('upload.reportCloseAria')}
            title={t('upload.reportCloseAria')}
            onClick={onDismiss}
          >
            <X size={16} aria-hidden />
          </button>
        ) : null}
      </div>

      {batch && filesValue ? (
        <dl className="upload-report-stats">
          <div className="upload-report-stat">
            <dt>{t('upload.reportDate')}</dt>
            <dd>{formatBatchDate(batch)}</dd>
          </div>
          <div className="upload-report-stat">
            <dt>{t('upload.reportFiles')}</dt>
            <dd>{filesValue}</dd>
          </div>
          <div className="upload-report-stat">
            <dt>{t('upload.reportObjects')}</dt>
            <dd>{numberFormat.format(batch.objectCount)}</dd>
          </div>
        </dl>
      ) : null}

      {appendedNote ? <p className="upload-report-note">{appendedNote}</p> : null}
      {geometryNote ? <p className="upload-report-note">{geometryNote}</p> : null}

      {!collapseSuccessList && !singleSuccessFile && visibleResults.length > 0 ? (
        <FileResultsList
          results={[...failedResults, ...successResults]}
          ariaLabel={t('upload.reportFilesAria')}
        />
      ) : null}

      {collapseSuccessList && failedResults.length > 0 ? (
        <FileResultsList results={failedResults} ariaLabel={t('upload.reportFilesAria')} />
      ) : null}

      {collapseSuccessList ? (
        <details className="upload-file-results-details">
          <summary className="upload-file-results-summary">
            {t('upload.reportShowFiles', { count: numberFormat.format(successResults.length) })}
          </summary>
          <FileResultsList results={successResults} ariaLabel={t('upload.reportFilesAria')} />
        </details>
      ) : null}

      {hasFailedInList ? (
        <p className="upload-report-hint">{t('upload.reportFailedInListHint')}</p>
      ) : null}

      {showReloadAction && status.kind !== 'undo' ? (
        <p className="upload-report-hint">{t('upload.reportReloadMapHint')}</p>
      ) : null}

      {hasActions ? (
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
      ) : null}
    </section>
  )
}
