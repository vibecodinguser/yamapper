import { CircleAlert, CircleCheck, CircleX, Info, type LucideIcon } from 'lucide-react'
import { useId } from 'react'
import { useLocale } from '@/hooks/useLocale'
import { formatDateDisplay, parseDateIso } from '@/lib/date_format'
import type { TranslateFn } from '@/lib/i18n'
import type { UploadBatchSummary } from '@/lib/upload_history'
import type { UploadStatus } from '@/lib/upload_logs'

type ReportOutcome = 'success' | 'partial' | 'error' | 'info'

type UploadReportProps = {
  status: UploadStatus
  /**
   * Файлы, которые остались в списке выбранных: их ошибки показаны в карточках
   * файлов, в отчёте они не повторяются.
   */
  hiddenFileNames?: readonly string[]
  /** Откат партии из отчёта; без него кнопки отмены в карточке нет. */
  undo?: { isUndoing: boolean; onUndo: () => void } | null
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
  if (status.kind === 'undo' || outcome === 'info') return status.message
  if (outcome === 'error') return t('upload.reportTitleError')
  if (outcome === 'partial') return t('upload.reportTitlePartial')
  return t('upload.reportTitleSuccess')
}

const formatBatchDate = (batch: UploadBatchSummary): string => {
  if (!batch.date) return '—'
  const parsed = parseDateIso(batch.date)
  return parsed ? formatDateDisplay(parsed) : batch.date
}

/** Итог загрузки: что получилось, сколько записано в Блокнот и что делать дальше. */
export const UploadReport = ({ status, hiddenFileNames = [], undo = null }: UploadReportProps) => {
  const { t, locale } = useLocale()
  const titleId = useId()
  const outcome = getOutcome(status)
  const Icon = OUTCOME_ICONS[outcome]
  const title = getTitle(status, outcome, t)
  const batch = status.kind === 'undo' ? undefined : status.batch

  const showMessage = status.message !== title && !(outcome === 'success' && batch)

  const hidden = new Set(hiddenFileNames)
  const allResults = status.fileResults ?? []
  const visibleResults = allResults.filter((result) => !hidden.has(result.name))
  const hasFailedInList =
    status.kind !== 'undo' &&
    outcome !== 'info' &&
    allResults.some((result) => !result.ok && hidden.has(result.name))

  const numberFormat = new Intl.NumberFormat(locale)
  let filesValue: string | null = null
  if (batch) {
    const uploaded = batch.files.length
    const total = Math.max(allResults.length, uploaded)
    filesValue =
      total > uploaded
        ? t('upload.reportFilesOfTotal', { uploaded, total })
        : numberFormat.format(uploaded)
  }

  return (
    <section className={`upload-report upload-report--${outcome}`} aria-labelledby={titleId}>
      <div className="upload-report-header">
        <Icon className="upload-report-icon" aria-hidden />
        <div className="upload-report-heading">
          <p className="upload-report-title" id={titleId}>
            {title}
          </p>
          {showMessage ? <p className="upload-report-message">{status.message}</p> : null}
        </div>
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

      {visibleResults.length > 0 ? (
        <ul className="upload-file-results" aria-label={t('upload.reportFilesAria')}>
          {visibleResults.map((result) => {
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
      ) : null}

      {hasFailedInList ? (
        <p className="upload-report-hint">{t('upload.reportFailedInListHint')}</p>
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
    </section>
  )
}
