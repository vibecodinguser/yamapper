import { Upload } from 'lucide-react'
import type { RefObject } from 'react'
import { UploadFileInput } from '@/components/UploadFileInput'
import { UploadLastBatchBanner } from '@/components/UploadLastBatchBanner'
import { UploadReport } from '@/components/UploadReport'
import { useFileDrop } from '@/hooks/useFileDrop'
import { useTranslate } from '@/hooks/useLocale'
import type { UploadBatchSummary } from '@/lib/upload_history'
import type { UploadStatus } from '@/lib/upload_logs'

type UploadResultScreenProps = {
  status: UploadStatus
  undo: { isUndoing: boolean; onUndo: () => void } | null
  lastBatch: UploadBatchSummary | null
  isUndoing: boolean
  inputRef: RefObject<HTMLInputElement | null>
  onUploadMore: () => void
  onUndoLastUpload: () => void
  onReloadMap?: () => void
  onRequireAuth: () => void
  onGrantDiskAccess?: () => void
  onFilesSelected: (fileList: FileList | null) => void
}

/** Экран результата загрузки, когда в форме не осталось выбранных файлов. */
export const UploadResultScreen = ({
  status,
  undo,
  lastBatch,
  isUndoing,
  inputRef,
  onUploadMore,
  onUndoLastUpload,
  onReloadMap,
  onRequireAuth,
  onGrantDiskAccess,
  onFilesSelected,
}: UploadResultScreenProps) => {
  const t = useTranslate()
  const { isDragOver, handleDragOver, handleDragLeave, handleDrop } = useFileDrop(onFilesSelected)

  return (
    <fieldset
      className={isDragOver ? 'upload-result-screen is-dragover' : 'upload-result-screen'}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <UploadReport
        status={status}
        undo={undo}
        onUploadMore={onUploadMore}
        onReloadMap={onReloadMap}
        onRequireAuth={onRequireAuth}
        onGrantDiskAccess={onGrantDiskAccess}
      />
      <div className="upload-result-drop-strip" aria-hidden="true">
        <Upload size={14} aria-hidden />
        <span>{t('upload.reportDropMoreHint')}</span>
      </div>
      {lastBatch ? (
        <UploadLastBatchBanner
          lastBatch={lastBatch}
          isUndoing={isUndoing}
          onUndo={onUndoLastUpload}
        />
      ) : null}
      <UploadFileInput
        inputRef={inputRef}
        ariaLabel={t('upload.chooseFile')}
        onFilesSelected={onFilesSelected}
      />
    </fieldset>
  )
}
