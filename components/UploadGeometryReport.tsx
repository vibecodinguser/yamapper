import { useTranslate } from '@/hooks/useLocale'
import type { UploadFilePreview } from '@/lib/upload_preview'

/** Статистика проверки геометрии файла и разбиения длинных объектов. */
export const UploadGeometryReport = ({ summary }: { summary: UploadFilePreview }) => {
  const t = useTranslate()
  const validation = summary.validation

  if (!validation) return null

  const hasProblems =
    validation.issueObjectCount > 0 ||
    validation.splitObjectCount > 0 ||
    validation.blockedObjectCount > 0 ||
    validation.overLimitObjectCount > 0

  // Когда замечаний нет, число объектов и вершин уже показано в строке метаданных файла.
  if (!hasProblems) return null

  return (
    <section
      className="upload-geometry-report upload-geometry-report--warning"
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
    </section>
  )
}
