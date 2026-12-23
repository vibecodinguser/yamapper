import { Upload } from 'lucide-react'
import { type ChangeEvent, type DragEvent, type MouseEvent, type RefObject, useState } from 'react'
import { UploadSelectedFiles } from '@/components/UploadSelectedFiles'
import { useTranslate } from '@/hooks/useLocale'
import type { SelectedFileEntry } from '@/hooks/usePolygonSelection'
import { ACCEPTED_FORMATS } from '@/lib/formats'

type PolygonUploadDropzoneProps = {
  selectedFiles: SelectedFileEntry[]
  selectionNotice: string | null
  isUploading: boolean
  inputRef: RefObject<HTMLInputElement | null>
  chooseFileButtonRef: RefObject<HTMLButtonElement | null>
  onOpenFilePicker: () => void
  onFilesSelected: (fileList: FileList | null) => void
  onRemoveFile: (id: string, event: MouseEvent<HTMLButtonElement>) => void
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

export const PolygonUploadDropzone = ({
  selectedFiles,
  selectionNotice,
  isUploading,
  inputRef,
  chooseFileButtonRef,
  onOpenFilePicker,
  onFilesSelected,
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
      className={getDropzoneClassName(isDragOver, isUploading)}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      aria-busy={isUploading}
    >
      <button
        type="button"
        className="upload-dropzone-pick"
        disabled={isUploading}
        onClick={onOpenFilePicker}
      >
        <Upload className="upload-dropzone-icon" aria-hidden />
        <span className="upload-dropzone-title">{t('upload.dropzoneTitle')}</span>
        {!hasFiles ? (
          <span className="upload-dropzone-subtitle">
            {t('upload.dropzoneSubtitleLine1')} <br /> {t('upload.dropzoneSubtitleLine2')}
          </span>
        ) : null}
      </button>
      {hasFiles ? (
        <UploadSelectedFiles
          files={selectedFiles}
          isUploading={isUploading}
          onRemove={onRemoveFile}
        />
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
        onClick={onOpenFilePicker}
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
  )
}
