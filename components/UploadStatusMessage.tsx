import type { UploadStatus } from '@/lib/upload_logs'
import { getUploadStatusClassName } from '@/lib/upload_status_ui'

type UploadStatusMessageProps = {
  status: UploadStatus
}

export const UploadStatusMessage = ({ status }: UploadStatusMessageProps) => (
  <div className="upload-status-message" aria-live="polite">
    <p className={getUploadStatusClassName(status.level)}>{status.message}</p>
    {status.fileResults && status.fileResults.length > 0 ? (
      <ul className="upload-file-results">
        {status.fileResults.map((result) => (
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
