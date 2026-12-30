import { CircleX } from 'lucide-react'
import { UploadPreviewThumb } from '@/components/UploadPreviewThumb'
import type { FilePreviewState } from '@/hooks/useUploadPreview'

type UploadFilePreviewProps = {
  state?: FilePreviewState
  hasError?: boolean
}

/** Высота превью — три строки карточки файла. */
const PREVIEW_SIZE = 60

export const UploadFilePreview = ({ state, hasError = false }: UploadFilePreviewProps) => {
  if (hasError || state?.status === 'error') {
    return (
      <div className="upload-file-preview upload-file-preview--error">
        <CircleX className="upload-file-preview-error-icon" size={24} aria-hidden />
      </div>
    )
  }

  if (state?.status !== 'ready' || state.shapes.length === 0) return null

  return (
    <div className="upload-file-preview">
      <UploadPreviewThumb shapes={state.shapes} size={PREVIEW_SIZE} />
    </div>
  )
}
