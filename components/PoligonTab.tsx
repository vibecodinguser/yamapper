import type { FormEvent, MouseEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { MassOperationsSection } from '@/components/MassOperationsSection'
import { PointDateField } from '@/components/PointDateField'
import { PolygonUploadDropzone } from '@/components/PolygonUploadDropzone'
import { UploadActions } from '@/components/UploadActions'
import { UploadProgressRing } from '@/components/UploadProgressRing'
import { UploadReport } from '@/components/UploadReport'
import type { UploadStatus } from '@/hooks/useFileUpload'
import { useTranslate } from '@/hooks/useLocale'
import { useMassOperations } from '@/hooks/useMassOperations'
import { usePolygonSelection } from '@/hooks/usePolygonSelection'
import { useUploadPreview } from '@/hooks/useUploadPreview'
import { AUTO_CRS, type CrsSelection } from '@/lib/crs'
import { formatDateDisplay, isValidDisplayDate, parseDateIso } from '@/lib/date_format'
import { requireAuthBeforeAction } from '@/lib/require_auth'
import { UPLOAD_PROGRESS } from '@/lib/upload/progress'
import type { UploadBatchSummary } from '@/lib/upload_history'

type PoligonTabProps = {
  isUploading: boolean
  progress: number
  currentFileName: string | null
  uploadStatus: UploadStatus | null
  isLoggedIn: boolean
  onRequireAuth: () => void
  onUpload: (input: {
    files: File[]
    date: string
    crsByFile?: ReadonlyMap<File, CrsSelection>
  }) => void
  onCancelUpload: () => void
  onResetUpload: () => void
  lastBatch?: UploadBatchSummary | null
  isUndoing?: boolean
  onUndoLastUpload?: () => void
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
  lastBatch = null,
  isUndoing = false,
  onUndoLastUpload = () => {},
}: PoligonTabProps) => {
  const t = useTranslate()
  const massOperations = useMassOperations(lastBatch?.batchId ?? null)
  const inputRef = useRef<HTMLInputElement>(null)
  const chooseFileButtonRef = useRef<HTMLButtonElement>(null)
  const [polygonDate, setPolygonDate] = useState(() => formatDateDisplay(new Date()))
  const [hasUploadSession, setHasUploadSession] = useState(false)
  const [crsSelections, setCrsSelections] = useState<Record<string, CrsSelection>>({})

  const handleFilesAdded = useCallback(
    function handleFilesAdded(): void {
      setHasUploadSession(false)
      onResetUpload()
    },
    [onResetUpload],
  )

  const {
    selectedFiles,
    selectionNotice,
    hasFiles,
    hasInvalidFiles,
    addFiles,
    removeFile,
    clearFiles,
    clearNotice,
  } = usePolygonSelection({
    uploadStatus,
    onFilesAdded: handleFilesAdded,
  })

  const { previews } = useUploadPreview(selectedFiles, crsSelections)

  useEffect(
    function cleanupCrsSelections(): void {
      const activeIds = new Set(selectedFiles.map((entry) => entry.id))
      setCrsSelections((previous) => {
        const activeEntries = Object.entries(previous).filter(([id]) => activeIds.has(id))
        if (activeEntries.length === Object.keys(previous).length) return previous
        return Object.fromEntries(activeEntries)
      })
    },
    [selectedFiles],
  )

  const handleCrsChange = useCallback(function handleCrsChange(
    fileId: string,
    selection: CrsSelection,
  ): void {
    setCrsSelections((previous) => ({ ...previous, [fileId]: selection }))
  }, [])

  const isDateValid = isValidDisplayDate(polygonDate)
  const showProgressUi =
    hasUploadSession || isUploading || uploadStatus !== null || lastBatch !== null
  const uploadButtonText = getUploadButtonText(
    isUploading,
    uploadStatus?.level === 'error' && hasFiles,
    t,
  )
  const reportBatchId = uploadStatus?.kind === 'undo' ? undefined : uploadStatus?.batch?.batchId
  const canUndoFromReport =
    reportBatchId !== undefined && lastBatch !== null && lastBatch.batchId === reportBatchId
  const showReport = !isUploading && uploadStatus !== null
  const showLastBatch = !isUploading && lastBatch !== null && !(showReport && canUndoFromReport)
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

  const ensureAuthenticated = function ensureAuthenticated(): boolean {
    return requireAuthBeforeAction({ isLoggedIn, onRequireAuth })
  }

  const openFilePicker = function openFilePicker(): void {
    if (isUploading || !ensureAuthenticated()) {
      return
    }
    inputRef.current?.click()
  }

  const handleFilesSelected = function handleFilesSelected(fileList: FileList | null): void {
    if (!ensureAuthenticated()) {
      return
    }
    addFiles(fileList ? Array.from(fileList) : [])
  }

  const handleFormSubmit = function handleFormSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    if (hasFiles && !hasInvalidFiles && isDateValid && !isUploading && ensureAuthenticated()) {
      setHasUploadSession(true)
      clearNotice()
      const files = selectedFiles.map((entry) => entry.file)
      const crsByFile = new Map<File, CrsSelection>()
      let hasManualCrs = false
      for (const entry of selectedFiles) {
        const selection = crsSelections[entry.id] ?? AUTO_CRS
        crsByFile.set(entry.file, selection)
        if (selection.kind !== 'auto') hasManualCrs = true
      }
      if (hasManualCrs) {
        onUpload({ files, date: polygonDate, crsByFile })
      } else {
        onUpload({ files, date: polygonDate })
      }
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
    const removingLastFile = selectedFiles.length === 1
    removeFile(id)
    if (removingLastFile) {
      requestAnimationFrame(() => chooseFileButtonRef.current?.focus())
    }
  }

  const handleClearFiles = function handleClearFiles(): void {
    if (isUploading) {
      return
    }
    clearFiles()
    setHasUploadSession(false)
    onResetUpload()
    requestAnimationFrame(() => chooseFileButtonRef.current?.focus())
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

        <PolygonUploadDropzone
          selectedFiles={selectedFiles}
          previews={previews}
          crsSelections={crsSelections}
          uploadStatus={uploadStatus}
          selectionNotice={selectionNotice}
          isUploading={isUploading}
          inputRef={inputRef}
          chooseFileButtonRef={chooseFileButtonRef}
          onOpenFilePicker={openFilePicker}
          onFilesSelected={handleFilesSelected}
          onCrsChange={handleCrsChange}
          onRemoveFile={handleRemoveFile}
        />

        {hasFiles || isUploading ? (
          <UploadActions
            isUploading={isUploading}
            hasFiles={hasFiles}
            hasInvalidFiles={hasInvalidFiles}
            isDateValid={isDateValid}
            uploadButtonText={uploadButtonText}
            canCancel={progress < UPLOAD_PROGRESS.uploadStart}
            chooseFileButtonRef={chooseFileButtonRef}
            onOpenFilePicker={openFilePicker}
            onCancelUpload={onCancelUpload}
            onClearFiles={handleClearFiles}
          />
        ) : null}

        {showProgressUi && (
          <div className="upload-progress" aria-live="polite">
            <UploadProgressRing progress={progress} isActive={isUploading} />
            {progressCurrentText ? (
              <p className="upload-progress-current">{progressCurrentText}</p>
            ) : null}
            {showReport && uploadStatus ? (
              <UploadReport
                status={uploadStatus}
                hiddenFileNames={selectedFiles.map((entry) => entry.file.name)}
                undo={canUndoFromReport ? { isUndoing, onUndo: onUndoLastUpload } : null}
              />
            ) : null}
            {showLastBatch && lastBatch ? (
              <div className="upload-undo">
                <p className="upload-undo-info">
                  {t('upload.undoLastInfo', {
                    date: lastBatch.date
                      ? formatDateDisplay(parseDateIso(lastBatch.date) ?? new Date())
                      : '—',
                    files: lastBatch.files.length,
                    objects: lastBatch.objectCount,
                  })}
                </p>
                <button
                  type="button"
                  className="submit-btn--outline upload-undo-btn"
                  disabled={isUndoing}
                  onClick={onUndoLastUpload}
                >
                  {isUndoing ? t('upload.undoing') : t('upload.undoLast')}
                </button>
              </div>
            ) : null}
            {!isUploading && lastBatch ? (
              <MassOperationsSection operations={massOperations} />
            ) : null}
          </div>
        )}
      </form>
    </div>
  )
}
