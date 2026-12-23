import { useCallback, useRef, useState } from 'react'
import { useTranslate } from '@/hooks/useLocale'
import { useSmoothProgress } from '@/hooks/useSmoothProgress'
import type { UploadStatus } from '@/lib/upload_logs'
import { executeUploadPipeline } from '@/lib/upload_pipeline_service'
import { beginUploadSession, endUploadSession } from '@/lib/upload_session'

export type { UploadStatus } from '@/lib/upload_logs'

type UseFileUploadOptions = {
  onAuthenticated?(): void
}

type PerformUploadInput = {
  files: File[]
  date: string
}

export function useFileUpload({ onAuthenticated }: UseFileUploadOptions = {}) {
  const t = useTranslate()
  const [isUploading, setIsUploading] = useState(false)
  const [uploadStatus, setUploadStatus] = useState<UploadStatus | null>(null)
  const [currentFileName, setCurrentFileName] = useState<string | null>(null)
  const isUploadingRef = useRef(false)
  const abortControllerRef = useRef<AbortController | null>(null)
  const { progress, setProgressTarget, resetProgress } = useSmoothProgress()

  const performUpload = useCallback(
    async ({ files, date }: PerformUploadInput) => {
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
          rawDate: date,
          onProgress: setProgressTarget,
          onCurrentFileChange: setCurrentFileName,
          signal: controller.signal,
          onAuthenticated,
          deps: { t },
        })
        setUploadStatus(result.status)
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
    performUpload,
    cancelUpload,
    resetUpload,
  }
}
