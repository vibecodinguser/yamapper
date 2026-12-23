import { X } from 'lucide-react'
import type { MouseEvent } from 'react'
import { useTranslate } from '@/hooks/useLocale'
import type { SelectedFileEntry } from '@/hooks/usePolygonSelection'
import { formatFileSize } from '@/lib/file_size'

type UploadSelectedFilesProps = {
  files: SelectedFileEntry[]
  isUploading: boolean
  onRemove: (id: string, event: MouseEvent<HTMLButtonElement>) => void
}

export const UploadSelectedFiles = ({ files, isUploading, onRemove }: UploadSelectedFilesProps) => {
  const t = useTranslate()

  return (
    <div className="upload-selected-files">
      {files.map((entry) => (
        <div className="upload-selected-file-row" key={entry.id}>
          <div className="upload-selected-file-info">
            <div className="upload-selected-file-line">
              <p
                className={
                  entry.error
                    ? 'upload-selected-file upload-selected-file--error'
                    : 'upload-selected-file'
                }
                title={entry.file.name}
              >
                {entry.file.name}
              </p>
              <span className="upload-selected-file-size">{formatFileSize(entry.file.size)}</span>
            </div>
            {entry.error ? (
              <span className="upload-selected-file-error" role="alert">
                {entry.error}
              </span>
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
      ))}
    </div>
  )
}
