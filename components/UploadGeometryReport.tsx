import { useEffect, useRef, useState } from 'react'
import { useTranslate } from '@/hooks/useLocale'
import { buildGeometryReportText, formatGeometryObjectLine } from '@/lib/geometry_report'
import type { UploadFilePreview } from '@/lib/upload_preview'

type CopyState = 'idle' | 'copied' | 'error'

const buildReportFileName = (fileName: string): string => {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._-]+/gu, '-')
  return `yamapper-geometry-report-${base || 'file'}.txt`
}

/** Отчёт о проверке геометрии файла и действиях разбиения. */
export const UploadGeometryReport = ({
  fileName,
  summary,
}: {
  fileName: string
  summary: UploadFilePreview
}) => {
  const t = useTranslate()
  const [copyState, setCopyState] = useState<CopyState>('idle')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const validation = summary.validation

  useEffect(function cleanupCopyTimer() {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current)
    }
  }, [])

  if (!validation) return null

  const reportText = buildGeometryReportText(validation, fileName, t)
  const hasProblems =
    validation.issueObjectCount > 0 ||
    validation.splitObjectCount > 0 ||
    validation.blockedObjectCount > 0 ||
    validation.overLimitObjectCount > 0

  const handleCopy = async (): Promise<void> => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API is not available')
      }
      await navigator.clipboard.writeText(reportText)
      setCopyState('copied')
    } catch {
      setCopyState('error')
    }
    if (timerRef.current !== null) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setCopyState('idle'), 2000)
  }

  const handleDownload = (): void => {
    const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = buildReportFileName(fileName)
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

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
      <div className="upload-geometry-report-actions">
        <button
          type="button"
          className="upload-geometry-report-button"
          aria-label={t('upload.geometryReportCopy')}
          title={t('upload.geometryReportCopy')}
          onClick={() => void handleCopy()}
        >
          {t('upload.geometryReportCopy')}
        </button>
        <button
          type="button"
          className="upload-geometry-report-button"
          aria-label={t('upload.geometryReportDownload')}
          title={t('upload.geometryReportDownload')}
          onClick={handleDownload}
        >
          {t('upload.geometryReportDownload')}
        </button>
        {copyState === 'copied' ? (
          <span className="upload-geometry-report-status" role="status">
            {t('upload.geometryReportCopied')}
          </span>
        ) : null}
        {copyState === 'error' ? (
          <span
            className="upload-geometry-report-status upload-geometry-report-status--error"
            role="alert"
          >
            {t('upload.geometryReportCopyError')}
          </span>
        ) : null}
      </div>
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
