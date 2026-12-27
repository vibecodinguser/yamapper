import { useTranslate } from '@/hooks/useLocale'
import { formatGeometryObjectLine } from '@/lib/geometry_report'
import type { UploadFilePreview } from '@/lib/upload_preview'

/** Отчёт о проверке геометрии файла и действиях разбиения. */
export const UploadGeometryReport = ({ summary }: { summary: UploadFilePreview }) => {
  const t = useTranslate()
  const validation = summary.validation

  if (!validation) return null

  const hasProblems =
    validation.issueObjectCount > 0 ||
    validation.splitObjectCount > 0 ||
    validation.blockedObjectCount > 0 ||
    validation.overLimitObjectCount > 0

  return (
    <section
      className={
        hasProblems
          ? 'upload-geometry-report upload-geometry-report--warning'
          : 'upload-geometry-report'
      }
      aria-label={t('upload.geometryReportTitle')}
    >
      <p className="upload-geometry-report-title">{t('upload.geometryReportTitle')}</p>
      <p className="upload-geometry-report-summary">
        {t('upload.geometryReportSummary', {
          objects: validation.objects.length,
          before: validation.vertexCountBefore,
          after: validation.vertexCountAfter,
        })}
      </p>
      <p className="upload-geometry-report-counts">
        {t('upload.geometryReportIssues', { count: validation.issueObjectCount })} ·{' '}
        {t('upload.geometryReportSplit', { count: validation.splitObjectCount })} ·{' '}
        {t('upload.geometryReportBlocked', { count: validation.blockedObjectCount })}
      </p>
      {validation.objects.length > 0 ? (
        <ul className="upload-geometry-report-list">
          {validation.objects.map((object) => (
            <li key={object.id}>{formatGeometryObjectLine(object, t)}</li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
