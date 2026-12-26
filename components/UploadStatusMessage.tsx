import type { UploadStatus } from '@/lib/upload_logs'
import { getUploadStatusClassName } from '@/lib/upload_status_ui'

type UploadStatusMessageProps = {
  status: UploadStatus
  /**
   * Файлы, чьи результаты уже показаны в списке выбранных файлов: их не нужно
   * повторять в отдельном списке результатов загрузки.
   */
  hiddenFileNames?: readonly string[]
}

export const UploadStatusMessage = ({ status, hiddenFileNames = [] }: UploadStatusMessageProps) => {
  const hidden = new Set(hiddenFileNames)
  const fileResults = (status.fileResults ?? []).filter((result) => !hidden.has(result.name))

  return (
    <div className="upload-status-message" aria-live="polite">
      <p className={getUploadStatusClassName(status.level)}>{status.message}</p>
      {fileResults.length > 0 ? (
        <ul className="upload-file-results">
          {fileResults.map((result) => (
            <li
              className={
                result.ok
                  ? 'upload-file-result upload-file-result--success'
                  : 'upload-file-result upload-file-result--error'
              }
              key={`${result.name}:${result.ok ? 'ok' : 'error'}`}
            >
              <span className="upload-file-result-body">
                <span className="upload-file-result-name" title={result.name}>
                  {result.name}
                </span>
                {!result.ok && result.message ? (
                  <span className="upload-file-result-message">{result.message}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
