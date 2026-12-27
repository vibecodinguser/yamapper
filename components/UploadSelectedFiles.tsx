import { X } from 'lucide-react'
import type { MouseEvent } from 'react'
import { UploadFileCrs } from '@/components/UploadFileCrs'
import { UploadFilePreview } from '@/components/UploadFilePreview'
import { useTranslate } from '@/hooks/useLocale'
import type { SelectedFileEntry } from '@/hooks/usePolygonSelection'
import type { FilePreviewState } from '@/hooks/useUploadPreview'
import { AUTO_CRS, type CrsSelection, isCrsSelectableFile } from '@/lib/crs'
import { formatFileSize } from '@/lib/file_size'
import { MAX_POINTS_LIMIT } from '@/lib/point_counter/core'
import type { UploadStatus } from '@/lib/upload_logs'

type UploadSelectedFilesProps = {
  files: SelectedFileEntry[]
  previews: Record<string, FilePreviewState>
  crsSelections: Record<string, CrsSelection>
  uploadStatus: UploadStatus | null
  isUploading: boolean
  onCrsChange: (fileId: string, selection: CrsSelection) => void
  onRemove: (id: string, event: MouseEvent<HTMLButtonElement>) => void
}

export const UploadSelectedFiles = ({
  files,
  previews,
  crsSelections,
  uploadStatus,
  isUploading,
  onCrsChange,
  onRemove,
}: UploadSelectedFilesProps) => {
  const t = useTranslate()
  const fileResults = uploadStatus?.fileResults ?? []

  return (
    <div className="upload-selected-files">
      {files.map((entry) => {
        const preview = previews[entry.id]
        const uploadResult = fileResults.find((result) => result.name === entry.file.name)
        const uploadErrorMessage =
          !entry.error &&
          uploadResult &&
          !uploadResult.ok &&
          uploadResult.message &&
          uploadResult.message !== uploadStatus?.message
            ? uploadResult.message
            : null
        const previewErrorMessage =
          !entry.error && preview?.status === 'error'
            ? `${t('upload.previewError')}: ${preview.message}`
            : null
        const fileError = entry.error ?? uploadErrorMessage ?? previewErrorMessage
        const previewMeta =
          !entry.error && !fileError && preview?.status === 'ready'
            ? t('upload.previewSummary', {
                objects: preview.summary.objectCount,
                vertices: preview.summary.vertexCount,
                size: formatFileSize(entry.file.size),
              })
            : null
        const loadingMeta =
          !entry.error && !fileError && preview?.status === 'loading'
            ? t('upload.previewLoading')
            : null

        return (
          <div className="upload-selected-file-row" key={entry.id}>
            {!entry.error && preview ? <UploadFilePreview state={preview} /> : null}
            <div className="upload-selected-file-info">
              <p
                className={
                  fileError
                    ? 'upload-selected-file upload-selected-file--error'
                    : 'upload-selected-file'
                }
                title={entry.file.name}
              >
                {entry.file.name}
              </p>
              {previewMeta ? <p className="upload-selected-file-meta">{previewMeta}</p> : null}
              {loadingMeta ? <p className="upload-selected-file-meta">{loadingMeta}</p> : null}
              {!entry.error && isCrsSelectableFile(entry.file.name) ? (
                <UploadFileCrs
                  selection={crsSelections[entry.id] ?? AUTO_CRS}
                  disabled={isUploading}
                  report={preview?.status === 'ready' ? preview.crs : undefined}
                  bounds={preview?.status === 'ready' ? preview.summary.bounds : null}
                  onChange={(selection) => onCrsChange(entry.id, selection)}
                />
              ) : null}
              {fileError ? (
                <span
                  className="upload-selected-file-error"
                  role={entry.error ? 'alert' : undefined}
                >
                  {fileError}
                </span>
              ) : null}
              {!entry.error &&
              preview?.status === 'ready' &&
              preview.summary.overLimitObjects.length > 0 ? (
                <div className="upload-preview-warning">
                  <p className="upload-preview-warning-title">
                    {t('upload.previewOverLimitFile', {
                      limit: MAX_POINTS_LIMIT,
                      count: preview.summary.overLimitObjects.length,
                    })}
                  </p>
                  <ul className="upload-preview-warning-list">
                    {preview.summary.overLimitObjects.map((object) => (
                      <li key={object.id}>
                        {t('upload.previewOverLimitItem', {
                          name: object.label,
                          vertices: object.vertexCount,
                        })}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="upload-selected-file-remove"
              disabled={isUploading}
              aria-label={t('upload.removeFile', { file: entry.file.name })}
              title={t('upload.removeFile', { file: entry.file.name })}
              onClick={(event) => onRemove(entry.id, event)}
            >
              <X size={14} aria-hidden />
            </button>
          </div>
        )
      })}
    </div>
  )
}
