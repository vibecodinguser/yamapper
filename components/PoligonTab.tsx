import { Upload, X } from 'lucide-react'
import {
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react'
import { PointDateField } from '@/components/PointDateField'
import { UploadProgressRing } from '@/components/UploadProgressRing'
import { UploadStatusMessage } from '@/components/UploadStatusMessage'
import type { UploadStatus } from '@/hooks/useFileUpload'
import { useTranslate } from '@/hooks/useLocale'
import { formatDateDisplay, isValidDisplayDate } from '@/lib/date_format'
import { formatFileSize } from '@/lib/file_size'
import { ACCEPTED_FORMATS, isAllowedFile } from '@/lib/formats'
import { requireAuthBeforeAction } from '@/lib/require_auth'

type PoligonTabProps = {
  isUploading: boolean
  progress: number
  currentFileName: string | null
  uploadStatus: UploadStatus | null
  isLoggedIn: boolean
  onRequireAuth: () => void
  onUpload: (input: { files: File[]; date: string }) => void
  onCancelUpload: () => void
  onResetUpload: () => void
}

type SelectedFileEntry = {
  id: string
  file: File
  error: string | null
}

function getDropzoneClassName(isDragOver: boolean, isUploading: boolean): string {
  const parts = ['upload-dropzone']
  if (isDragOver) {
    parts.push('is-dragover')
  }
  if (isUploading) {
    parts.push('is-uploading')
  }
  return parts.join(' ')
}

function getChooseFileButtonText(
  isUploading: boolean,
  hasFiles: boolean,
  t: ReturnType<typeof useTranslate>,
): string {
  let text: string
  if (isUploading) {
    text = t('common.uploading')
  } else if (hasFiles) {
    text = t('upload.addFiles')
  } else {
    text = t('upload.chooseFile')
  }
  return text
}

function getUploadButtonText(
  isUploading: boolean,
  isRetry: boolean,
  t: ReturnType<typeof useTranslate>,
): string {
  let text: string
  if (isUploading) {
    text = t('common.uploading')
  } else if (isRetry) {
    text = t('upload.retryUpload')
  } else {
    text = t('common.upload')
  }
  return text
}

function getUploadStatusMessage(
  isUploading: boolean,
  uploadStatus: UploadStatus | null,
): ReactNode {
  let message: ReactNode = null
  if (!isUploading && uploadStatus) {
    message = <UploadStatusMessage status={uploadStatus} />
  }
  return message
}

function getFileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`
}

export const PoligonTab = ({
  isUploading,
  progress,
  currentFileName,
  uploadStatus,
  isLoggedIn,
  onRequireAuth,
  onUpload,
  onCancelUpload,
  onResetUpload,
}: PoligonTabProps) => {
  const t = useTranslate()
  const inputRef = useRef<HTMLInputElement>(null)
  const chooseFileButtonRef = useRef<HTMLButtonElement>(null)
  const nextFileIdRef = useRef(0)
  const [polygonDate, setPolygonDate] = useState(() => formatDateDisplay(new Date()))
  const [selectedFiles, setSelectedFiles] = useState<SelectedFileEntry[]>([])
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const [hasUploadSession, setHasUploadSession] = useState(false)
  const isDateValid = isValidDisplayDate(polygonDate)
  const hasInvalidFiles = selectedFiles.some((entry) => entry.error !== null)
  const hasFiles = selectedFiles.length > 0
  const showProgressUi = hasUploadSession || isUploading || uploadStatus !== null
  const dropzoneClassName = getDropzoneClassName(isDragOver, isUploading)
  const chooseFileButtonText = getChooseFileButtonText(isUploading, hasFiles, t)
  const uploadButtonText = getUploadButtonText(
    isUploading,
    uploadStatus?.level === 'error' && hasFiles,
    t,
  )
  const uploadStatusMessage = getUploadStatusMessage(isUploading, uploadStatus)
  let progressCurrentText: string | null = null
  if (isUploading) {
    if (currentFileName) {
      progressCurrentText = t('upload.processing', { file: currentFileName })
    } else if (progress >= 80) {
      progressCurrentText = t('upload.savingToDisk')
    } else {
      progressCurrentText = t('common.uploading')
    }
  }

  useEffect(
    function trackUploadSession(): void {
      if (isUploading || uploadStatus) {
        setHasUploadSession(true)
      }
    },
    [isUploading, uploadStatus],
  )

  useEffect(
    function clearUploadedFiles(): void {
      if (!uploadStatus) {
        return
      }

      if (uploadStatus.fileResults && uploadStatus.fileResults.length > 0) {
        const failedNames = new Set(
          uploadStatus.fileResults.filter((result) => !result.ok).map((result) => result.name),
        )
        setSelectedFiles((files) => files.filter((entry) => failedNames.has(entry.file.name)))
        return
      }

      if (uploadStatus.level === 'success') {
        setSelectedFiles([])
      }
    },
    [uploadStatus],
  )

  const ensureAuthenticated = function ensureAuthenticated(): boolean {
    return requireAuthBeforeAction({ isLoggedIn, onRequireAuth })
  }

  const validateFile = function validateFile(file: File): string | null {
    if (file.size === 0) {
      return t('upload.emptyFile')
    }
    if (!isAllowedFile(file.name)) {
      return t('upload.unsupportedFileType')
    }
    return null
  }

  const openFilePicker = function openFilePicker(): void {
    if (isUploading || !ensureAuthenticated()) {
      return
    }
    inputRef.current?.click()
  }

  const handleFile = function handleFile(fileList: FileList | null): void {
    if (!ensureAuthenticated()) {
      return
    }

    const incomingFiles = fileList ? Array.from(fileList) : []
    if (incomingFiles.length === 0) {
      return
    }

    const knownKeys = new Set(selectedFiles.map((entry) => getFileKey(entry.file)))
    const additions: SelectedFileEntry[] = []
    const duplicateNames: string[] = []

    for (const file of incomingFiles) {
      const key = getFileKey(file)
      if (knownKeys.has(key)) {
        duplicateNames.push(file.name)
        continue
      }
      knownKeys.add(key)
      additions.push({
        id: String(nextFileIdRef.current),
        file,
        error: validateFile(file),
      })
      nextFileIdRef.current += 1
    }

    if (duplicateNames.length > 0) {
      setSelectionNotice(t('upload.duplicateFile', { file: duplicateNames.join(', ') }))
    } else {
      setSelectionNotice(null)
    }

    if (additions.length > 0) {
      setSelectedFiles((files) => [...files, ...additions])
      setHasUploadSession(false)
      onResetUpload()
    }
  }

  const handleDragOver = function handleDragOver(event: DragEvent): void {
    event.preventDefault()
    setIsDragOver(true)
  }

  const handleDragLeave = function handleDragLeave(event: DragEvent): void {
    event.preventDefault()
    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
      setIsDragOver(false)
    }
  }

  const handleDrop = function handleDrop(event: DragEvent): void {
    event.preventDefault()
    event.stopPropagation()
    setIsDragOver(false)
    handleFile(event.dataTransfer.files)
  }

  const handleFormSubmit = function handleFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (hasFiles && !hasInvalidFiles && isDateValid && !isUploading && ensureAuthenticated()) {
      setHasUploadSession(true)
      setSelectionNotice(null)
      onUpload({ files: selectedFiles.map((entry) => entry.file), date: polygonDate })
    }
  }

  const handleRemoveFile = function handleRemoveFile(
    id: string,
    event: MouseEvent<HTMLButtonElement>,
  ): void {
    event.preventDefault()
    event.stopPropagation()
    if (isUploading) {
      return
    }
    const nextFiles = selectedFiles.filter((entry) => entry.id !== id)
    setSelectedFiles(nextFiles)
    setSelectionNotice(null)
    if (nextFiles.length === 0) {
      requestAnimationFrame(() => chooseFileButtonRef.current?.focus())
    }
  }

  const handleClearFiles = function handleClearFiles(): void {
    if (isUploading) {
      return
    }
    setSelectedFiles([])
    setSelectionNotice(null)
    setHasUploadSession(false)
    onResetUpload()
    requestAnimationFrame(() => chooseFileButtonRef.current?.focus())
  }

  const handleFileInputChange = function handleFileInputChange(
    event: ChangeEvent<HTMLInputElement>,
  ): void {
    handleFile(event.target.files)
    event.target.value = ''
  }

  return (
    <div className="tab-panel">
      <form className="upload-form" onSubmit={handleFormSubmit}>
        <div className="coords-row--polygon">
          <PointDateField
            id="polygon_date"
            value={polygonDate}
            disabled={isUploading}
            invalid={!isDateValid}
            centerPlaceholderWithButton
            onChange={setPolygonDate}
          />
          {!isDateValid ? (
            <p className="upload-field-error" role="alert">
              {t('common.invalidDateFormat')}
            </p>
          ) : null}
        </div>

        <fieldset
          className={dropzoneClassName}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          aria-busy={isUploading}
        >
          <button
            type="button"
            className="upload-dropzone-pick"
            disabled={isUploading}
            onClick={openFilePicker}
          >
            <Upload className="upload-dropzone-icon" aria-hidden />
            <span className="upload-dropzone-title">{t('upload.dropzoneTitle')}</span>
            {selectedFiles.length === 0 ? (
              <span className="upload-dropzone-subtitle">
                {t('upload.dropzoneSubtitleLine1')} <br /> {t('upload.dropzoneSubtitleLine2')}
              </span>
            ) : null}
          </button>
          {selectedFiles.length > 0 ? (
            <div className="upload-selected-files">
              {selectedFiles.map((entry) => (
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
                      <span className="upload-selected-file-size">
                        {formatFileSize(entry.file.size)}
                      </span>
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
                    onClick={(event) => handleRemoveFile(entry.id, event)}
                  >
                    <X size={14} aria-hidden />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          {selectionNotice ? (
            <p className="upload-field-error" role="alert">
              {selectionNotice}
            </p>
          ) : null}
          <button
            ref={chooseFileButtonRef}
            type="button"
            className="submit-btn--inline upload-dropzone-choose"
            disabled={isUploading}
            onClick={openFilePicker}
          >
            {chooseFileButtonText}
          </button>
          <input
            ref={inputRef}
            id="polygon-file-input"
            type="file"
            accept={ACCEPTED_FORMATS}
            multiple
            hidden
            disabled={isUploading}
            aria-label={chooseFileButtonText}
            onChange={handleFileInputChange}
          />
        </fieldset>

        {hasFiles || isUploading || uploadStatus !== null ? (
          <div className="upload-actions">
            {isUploading ? (
              <button
                type="button"
                className="submit-btn--outline upload-cancel-btn"
                onClick={onCancelUpload}
              >
                {t('upload.cancelUpload')}
              </button>
            ) : (
              <>
                {hasFiles ? (
                  <button
                    type="submit"
                    className="submit-btn--inline upload-submit-btn"
                    disabled={hasInvalidFiles || !isDateValid}
                  >
                    {uploadButtonText}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="submit-btn--outline upload-clear-btn"
                  onClick={handleClearFiles}
                >
                  {t('upload.clearFiles')}
                </button>
              </>
            )}
          </div>
        ) : null}

        {showProgressUi && (
          <div className="upload-progress" aria-live="polite">
            <UploadProgressRing progress={progress} isActive={isUploading} />
            {progressCurrentText ? (
              <p className="upload-progress-current">{progressCurrentText}</p>
            ) : null}
            {uploadStatusMessage}
          </div>
        )}
      </form>
    </div>
  )
}
