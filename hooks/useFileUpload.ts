import { useCallback, useEffect, useRef, useState } from 'react'
import { browser } from 'wxt/browser'
import { useLocale } from '@/hooks/useLocale'
import { useSmoothProgress } from '@/hooks/useSmoothProgress'
import type { CrsSelection } from '@/lib/crs'
import type { UndoUploadResult, UploadStatus } from '@/lib/upload/types'
import {
  GET_LAST_UPLOAD_BATCH_ACTION,
  UNDO_LAST_UPLOAD_ACTION,
  type UploadBatchSummary,
} from '@/lib/upload_history'
import { executeUploadPipeline } from '@/lib/upload_pipeline_service'
import { beginUploadSession, endUploadSession } from '@/lib/upload_session'

export type { UploadStatus } from '@/lib/upload/types'

type UseFileUploadOptions = {
  onAuthenticated?(): void
}

type PerformUploadInput = {
  files: File[]
  date: string
  crsByFile?: ReadonlyMap<File, CrsSelection>
}

export function useFileUpload({ onAuthenticated }: UseFileUploadOptions = {}) {
  const { t, locale } = useLocale()
  const [isUploading, setIsUploading] = useState(false)
  const [uploadStatus, setUploadStatus] = useState<UploadStatus | null>(null)
  const [currentFileName, setCurrentFileName] = useState<string | null>(null)
  const [lastBatch, setLastBatch] = useState<UploadBatchSummary | null>(null)
  const [isUndoing, setIsUndoing] = useState(false)
  const isUploadingRef = useRef(false)
  const abortControllerRef = useRef<AbortController | null>(null)
  const { progress, setProgressTarget, resetProgress } = useSmoothProgress()

  const loadLastBatch = useCallback(async function loadLastBatch(): Promise<void> {
    try {
      const response = (await browser.runtime.sendMessage({
        action: GET_LAST_UPLOAD_BATCH_ACTION,
      })) as { ok?: boolean; batch?: UploadBatchSummary | null } | undefined
      if (response?.ok) {
        setLastBatch(response.batch ?? null)
      }
    } catch {
      // История — подсказка, а не обязательная часть формы.
    }
  }, [])

  useEffect(
    function loadUploadHistoryOnOpen() {
      void loadLastBatch()
    },
    [loadLastBatch],
  )

  const performUpload = useCallback(
    async ({ files, date, crsByFile }: PerformUploadInput) => {
      const controller = new AbortController()
      abortControllerRef.current = controller

      const onBegin = () => {
        resetProgress()
        setIsUploading(true)
        setUploadStatus(null)
        setCurrentFileName(null)
      }

      const started = await beginUploadSession({ isUploadingRef, onBegin })
      if (!started) return

      try {
        const result = await executeUploadPipeline({
          files,
          crsByFile,
          rawDate: date,
          onProgress: setProgressTarget,
          onCurrentFileChange: setCurrentFileName,
          signal: controller.signal,
          onAuthenticated,
          deps: { t },
        })
        if (result.batch) {
          setUploadStatus({ ...result.status, batch: result.batch })
          setLastBatch(result.batch)
        } else {
          setUploadStatus(result.status)
        }
      } catch (error) {
        setProgressTarget(100)
        const message = error instanceof Error ? error.message : t('upload.uploadError')
        setUploadStatus({ level: 'error', message })
      } finally {
        setCurrentFileName(null)
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null
        }
        const onEnd = () => setIsUploading(false)
        endUploadSession({ isUploadingRef, onEnd })
      }
    },
    [onAuthenticated, resetProgress, setProgressTarget, t],
  )

  const cancelUpload = useCallback(function cancelUpload(): void {
    abortControllerRef.current?.abort()
  }, [])

  const undoLastUpload = useCallback(
    async function undoLastUpload(): Promise<void> {
      if (isUndoing) return
      setIsUndoing(true)
      try {
        const response = (await browser.runtime.sendMessage({
          action: UNDO_LAST_UPLOAD_ACTION,
          batchId: lastBatch?.batchId,
          locale,
        })) as UndoUploadResult | undefined
        if (response?.ok) {
          setUploadStatus({
            level: 'success',
            kind: 'undo',
            message:
              response.message ?? t('upload.undoComplete', { count: response.removedCount ?? 0 }),
          })
          await loadLastBatch()
        } else {
          setUploadStatus({
            level: 'error',
            kind: 'undo',
            message: response?.message ?? t('upload.undoFailed'),
          })
        }
      } catch {
        setUploadStatus({ level: 'error', kind: 'undo', message: t('upload.undoFailed') })
      } finally {
        setIsUndoing(false)
      }
    },
    [isUndoing, lastBatch?.batchId, loadLastBatch, locale, t],
  )

  const resetUpload = useCallback(
    function resetUpload(): void {
      resetProgress()
      setUploadStatus(null)
      setCurrentFileName(null)
    },
    [resetProgress],
  )

  return {
    isUploading,
    progress,
    uploadStatus,
    currentFileName,
    lastBatch,
    isUndoing,
    performUpload,
    cancelUpload,
    undoLastUpload,
    resetUpload,
  }
}
