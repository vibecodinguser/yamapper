import { UploadPreviewThumb } from '@/components/UploadPreviewThumb'
import type { FilePreviewState } from '@/hooks/useUploadPreview'

type UploadFilePreviewProps = {
  state: FilePreviewState
}

/** Высота превью — три строки карточки файла. */
const PREVIEW_SIZE = 60

export const UploadFilePreview = ({ state }: UploadFilePreviewProps) => {
  if (state.status !== 'ready' || state.shapes.length === 0) return null

  return (
    <div className="upload-file-preview">
      <UploadPreviewThumb shapes={state.shapes} size={PREVIEW_SIZE} />
    </div>
  )
}
