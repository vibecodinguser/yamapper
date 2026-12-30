import { useTranslate } from '@/hooks/useLocale'

type UploadReportStatsProps = {
  date: string
  files: string
  objects: string
}

/** Плитки с датой, числом файлов и объектов в отчёте о загрузке. */
export const UploadReportStats = ({ date, files, objects }: UploadReportStatsProps) => {
  const t = useTranslate()

  return (
    <dl className="upload-report-stats">
      <div className="upload-report-stat">
        <dt>{t('upload.reportDate')}</dt>
        <dd>{date}</dd>
      </div>
      <div className="upload-report-stat">
        <dt>{t('upload.reportFiles')}</dt>
        <dd>{files}</dd>
      </div>
      <div className="upload-report-stat">
        <dt>{t('upload.reportObjects')}</dt>
        <dd>{objects}</dd>
      </div>
    </dl>
  )
}
