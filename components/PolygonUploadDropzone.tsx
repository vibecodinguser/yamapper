import { Plus, Upload } from 'lucide-react'
import { type ChangeEvent, type DragEvent, type MouseEvent, type RefObject, useState } from 'react'
import { UploadSelectedFiles } from '@/components/UploadSelectedFiles'
import { useTranslate } from '@/hooks/useLocale'
import type { SelectedFileEntry } from '@/hooks/usePolygonSelection'
import type { FilePreviewState } from '@/hooks/useUploadPreview'
import type { CrsSelection } from '@/lib/crs'
import { ACCEPTED_FORMATS } from '@/lib/formats'
import type { UploadStatus } from '@/lib/upload_logs'

type PolygonUploadDropzoneProps = {
  selectedFiles: SelectedFileEntry[]
  previews: Record<string, FilePreviewState>
  crsSelections: Record<string, CrsSelection>
  uploadStatus: UploadStatus | null
  selectionNotice: string | null
  isUploading: boolean
  inputRef: RefObject<HTMLInputElement | null>
  chooseFileButtonRef: RefObject<HTMLButtonElement | null>
  onOpenFilePicker: () => void
  onFilesSelected: (fileList: FileList | null) => void
  onCrsChange: (fileId: string, selection: CrsSelection) => void
  onRemoveFile: (id: string, event: MouseEvent<HTMLButtonElement>) => void
}

function getDropzoneClassName(
  isDragOver: boolean,
  isUploading: boolean,
  hasFiles: boolean,
): string {
  const parts = ['upload-dropzone']
  if (isDragOver) {
    parts.push('is-dragover')
  }
  if (isUploading) {
    parts.push('is-uploading')
  }
  if (hasFiles) {
    parts.push('has-files')
  }
  return parts.join(' ')
}

export const PolygonUploadDropzone = ({
  selectedFiles,
  previews,
  crsSelections,
  uploadStatus,
  selectionNotice,
  isUploading,
  inputRef,
  chooseFileButtonRef,
  onOpenFilePicker,
  onFilesSelected,
  onCrsChange,
  onRemoveFile,
}: PolygonUploadDropzoneProps) => {
  const t = useTranslate()
  const [isDragOver, setIsDragOver] = useState(false)
  const hasFiles = selectedFiles.length > 0

  let chooseFileButtonText: string
  if (isUploading) {
    chooseFileButtonText = t('common.uploading')
  } else if (hasFiles) {
    chooseFileButtonText = t('upload.addFiles')
  } else {
    chooseFileButtonText = t('upload.chooseFile')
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
    onFilesSelected(event.dataTransfer.files)
  }

  const handleFileInputChange = function handleFileInputChange(
    event: ChangeEvent<HTMLInputElement>,
  ): void {
    onFilesSelected(event.target.files)
    event.target.value = ''
  }

  return (
    <fieldset
      className={getDropzoneClassName(isDragOver, isUploading, hasFiles)}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      aria-busy={isUploading}
    >
      {!hasFiles ? (
        <button
          type="button"
          className="upload-dropzone-pick"
          disabled={isUploading}
          onClick={onOpenFilePicker}
        >
          <Upload className="upload-dropzone-icon" aria-hidden />
          <span className="upload-dropzone-title">{t('upload.dropzoneTitle')}</span>
          <span className="upload-dropzone-subtitle">
            {t('upload.dropzoneSubtitleLine1')} <br /> {t('upload.dropzoneSubtitleLine2')}
          </span>
        </button>
      ) : null}
      {hasFiles ? (
        <section className="upload-files-section" aria-label={t('upload.selectedFilesAria')}>
          <div className="upload-files-header">
            <p className="upload-files-title">
              {t('upload.selectedFilesTitle', { count: selectedFiles.length })}
            </p>
            <button
              ref={chooseFileButtonRef}
              type="button"
              className="upload-files-add-btn"
              disabled={isUploading}
              onClick={onOpenFilePicker}
            >
              <Plus size={14} aria-hidden />
              {t('upload.addFiles')}
            </button>
          </div>
          <UploadSelectedFiles
            files={selectedFiles}
            previews={previews}
            crsSelections={crsSelections}
            uploadStatus={uploadStatus}
            isUploading={isUploading}
            onCrsChange={onCrsChange}
            onRemove={onRemoveFile}
          />
        </section>
      ) : null}
      {selectionNotice ? (
        <p className="upload-field-error" role="alert">
          {selectionNotice}
        </p>
      ) : null}
      {!hasFiles ? (
        <button
          ref={chooseFileButtonRef}
          type="button"
          className="submit-btn--inline upload-dropzone-choose"
          disabled={isUploading}
          onClick={onOpenFilePicker}
        >
          {chooseFileButtonText}
        </button>
      ) : null}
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
  )
}
