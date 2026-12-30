import { Upload } from 'lucide-react'
import type { ChangeEvent, DragEvent, FormEvent, MouseEvent } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PointDateField } from '@/components/PointDateField'
import { PolygonUploadDropzone } from '@/components/PolygonUploadDropzone'
import { UploadActions } from '@/components/UploadActions'
import { UploadProgressRing } from '@/components/UploadProgressRing'
import { UploadReport } from '@/components/UploadReport'
import type { UploadStatus } from '@/hooks/useFileUpload'
import { useTranslate } from '@/hooks/useLocale'
import { useOccupiedDates } from '@/hooks/useOccupiedDates'
import { usePolygonSelection } from '@/hooks/usePolygonSelection'
import { useUploadPreview } from '@/hooks/useUploadPreview'
import { AUTO_CRS, type CrsSelection } from '@/lib/crs'
import {
  formatDateDisplay,
  formatDateIso,
  isValidDisplayDate,
  parseDateDisplay,
  parseDateIso,
} from '@/lib/date_format'
import { ACCEPTED_FORMATS } from '@/lib/formats'
import { requireAuthBeforeAction } from '@/lib/require_auth'
import { UPLOAD_PROGRESS } from '@/lib/upload/progress'
import type { UploadBatchSummary } from '@/lib/upload_history'

type SubmittedFileEntry = {
  file: File
  crs: CrsSelection
}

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
  /** Ручное обновление редактора НЯК, если автообновление после загрузки выключено. */
  onReloadMap?: () => void
  /** Запрос прав браузера на Яндекс.Диск из сводки при `PERMISSION_REQUIRED`. */
  onGrantDiskAccess?: () => void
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
  onReloadMap,
  onGrantDiskAccess,
}: PoligonTabProps) => {
  const t = useTranslate()
  const { occupiedDates } = useOccupiedDates()
  const inputRef = useRef<HTMLInputElement>(null)
  const chooseFileButtonRef = useRef<HTMLButtonElement>(null)
  const [polygonDate, setPolygonDate] = useState(() => formatDateDisplay(new Date()))
  const [crsSelections, setCrsSelections] = useState<Record<string, CrsSelection>>({})
  const [lastSubmittedEntries, setLastSubmittedEntries] = useState<SubmittedFileEntry[]>([])
  const [isResultDragOver, setIsResultDragOver] = useState(false)

  const handleFilesAdded = useCallback(
    function handleFilesAdded(): void {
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
  const parsedPolygonDate = isDateValid ? parseDateDisplay(polygonDate) : undefined
  const isSelectedDateOccupied =
    parsedPolygonDate !== undefined && occupiedDates.has(formatDateIso(parsedPolygonDate))
  const uploadButtonText = getUploadButtonText(
    isUploading,
    uploadStatus?.level === 'error' && hasFiles,
    t,
  )
  const reportBatchId = uploadStatus?.kind === 'undo' ? undefined : uploadStatus?.batch?.batchId
  const canUndoFromReport =
    reportBatchId !== undefined && lastBatch !== null && lastBatch.batchId === reportBatchId
  const showReport = !isUploading && uploadStatus !== null
  const isUndoReport = showReport && uploadStatus.kind === 'undo'
  const isResultScreen = showReport && !hasFiles && !isUndoReport
  const isInlineUploadReport = showReport && hasFiles && !isUndoReport
  const showLastBatch = !isUploading && lastBatch !== null && !(showReport && canUndoFromReport)
  const canRestoreLastFiles =
    uploadStatus?.kind === 'undo' &&
    uploadStatus.level === 'success' &&
    lastSubmittedEntries.length > 0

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
      clearNotice()
      const submitted: SubmittedFileEntry[] = selectedFiles.map((entry) => ({
        file: entry.file,
        crs: crsSelections[entry.id] ?? AUTO_CRS,
      }))
      setLastSubmittedEntries(submitted)
      const files = submitted.map((entry) => entry.file)
      const crsByFile = new Map<File, CrsSelection>()
      let hasManualCrs = false
      for (const entry of submitted) {
        crsByFile.set(entry.file, entry.crs)
        if (entry.crs.kind !== 'auto') hasManualCrs = true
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
    onResetUpload()
    requestAnimationFrame(() => chooseFileButtonRef.current?.focus())
  }

  const handleStartNewUpload = function handleStartNewUpload(): void {
    setIsResultDragOver(false)
    onResetUpload()
    requestAnimationFrame(() => chooseFileButtonRef.current?.focus())
  }

  const handleDismissReport = function handleDismissReport(): void {
    onResetUpload()
  }

  const handleRestoreLastFiles = function handleRestoreLastFiles(): void {
    if (lastSubmittedEntries.length === 0) return
    const filesToRestore = lastSubmittedEntries.map((entry) => entry.file)
    const crsByFile = new Map(lastSubmittedEntries.map((entry) => [entry.file, entry.crs]))
    const restored = addFiles(filesToRestore)
    if (restored.length > 0) {
      setCrsSelections((previous) => {
        const next = { ...previous }
        for (const entry of restored) {
          const crs = crsByFile.get(entry.file)
          if (crs && crs.kind !== 'auto') {
            next[entry.id] = crs
          }
        }
        return next
      })
    }
    setLastSubmittedEntries([])
  }

  const handleResultDragOver = function handleResultDragOver(event: DragEvent): void {
    event.preventDefault()
    setIsResultDragOver(true)
  }

  const handleResultDragLeave = function handleResultDragLeave(event: DragEvent): void {
    event.preventDefault()
    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
      setIsResultDragOver(false)
    }
  }

  const handleResultDrop = function handleResultDrop(event: DragEvent): void {
    event.preventDefault()
    event.stopPropagation()
    setIsResultDragOver(false)
    handleFilesSelected(event.dataTransfer.files)
  }

  const handleResultFileInputChange = function handleResultFileInputChange(
    event: ChangeEvent<HTMLInputElement>,
  ): void {
    handleFilesSelected(event.target.files)
    event.target.value = ''
  }

  const lastBatchBanner =
    showLastBatch && lastBatch ? (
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
    ) : null

  return (
    <div className="tab-panel">
      <form className="upload-form" onSubmit={handleFormSubmit}>
        {isUploading ? (
          <>
            <div className="upload-progress">
              <UploadProgressRing progress={progress} isActive />
              {progressCurrentText ? (
                <p className="upload-progress-current" aria-live="polite">
                  {progressCurrentText}
                </p>
              ) : null}
            </div>
            <UploadActions
              isUploading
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
          </>
        ) : isResultScreen && uploadStatus ? (
          <fieldset
            className={
              isResultDragOver ? 'upload-result-screen is-dragover' : 'upload-result-screen'
            }
            onDragOver={handleResultDragOver}
            onDragLeave={handleResultDragLeave}
            onDrop={handleResultDrop}
          >
            <UploadReport
              status={uploadStatus}
              undo={canUndoFromReport ? { isUndoing, onUndo: onUndoLastUpload } : null}
              onUploadMore={handleStartNewUpload}
              onReloadMap={onReloadMap}
              onRequireAuth={onRequireAuth}
              onGrantDiskAccess={onGrantDiskAccess}
            />
            <div className="upload-result-drop-strip" aria-hidden="true">
              <Upload size={14} aria-hidden />
              <span>{t('upload.reportDropMoreHint')}</span>
            </div>
            {lastBatchBanner}
            <input
              ref={inputRef}
              id="polygon-file-input"
              type="file"
              accept={ACCEPTED_FORMATS}
              multiple
              hidden
              aria-label={t('upload.chooseFile')}
              onChange={handleResultFileInputChange}
            />
          </fieldset>
        ) : (
          <>
            {isUndoReport && uploadStatus ? (
              <UploadReport
                status={uploadStatus}
                onDismiss={handleDismissReport}
                onReloadMap={onReloadMap}
                onRestoreFiles={canRestoreLastFiles ? handleRestoreLastFiles : undefined}
                onRequireAuth={onRequireAuth}
                onGrantDiskAccess={onGrantDiskAccess}
              />
            ) : null}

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
              ) : isSelectedDateOccupied ? (
                <p className="upload-date-occupied-hint">{t('dateField.occupiedHint')}</p>
              ) : null}
            </div>

            {isInlineUploadReport && uploadStatus ? (
              <UploadReport
                status={uploadStatus}
                hiddenFileNames={selectedFiles.map((entry) => entry.file.name)}
                undo={canUndoFromReport ? { isUndoing, onUndo: onUndoLastUpload } : null}
                onDismiss={handleDismissReport}
                onReloadMap={onReloadMap}
                onRequireAuth={onRequireAuth}
                onGrantDiskAccess={onGrantDiskAccess}
              />
            ) : null}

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

            {hasFiles ? (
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

            {lastBatchBanner}
          </>
        )}
      </form>
    </div>
  )
}
