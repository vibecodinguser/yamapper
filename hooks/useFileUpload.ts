import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslate } from '@/hooks/useLocale'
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
  const [progress, setProgress] = useState(0)
  const [uploadStatus, setUploadStatus] = useState<UploadStatus | null>(null)
  const [currentFileName, setCurrentFileName] = useState<string | null>(null)
  const isUploadingRef = useRef(false)
  const abortControllerRef = useRef<AbortController | null>(null)
  const progressValueRef = useRef(0)
  const progressTargetRef = useRef(0)
  const progressFrameRef = useRef<number | null>(null)

  const stopProgressAnimation = useCallback(function stopProgressAnimation(): void {
    if (progressFrameRef.current !== null) {
      cancelAnimationFrame(progressFrameRef.current)
      progressFrameRef.current = null
    }
  }, [])

  const animateProgress = useCallback(function animateProgress(): void {
    const target = progressTargetRef.current
    const current = progressValueRef.current
    const difference = target - current
    if (Math.abs(difference) < 0.05) {
      progressValueRef.current = target
      setProgress(target)
      progressFrameRef.current = null
      return
    }

    progressValueRef.current = current + difference * 0.12
    setProgress(progressValueRef.current)
    progressFrameRef.current = requestAnimationFrame(animateProgress)
  }, [])

  const setProgressTarget = useCallback(
    function setProgressTarget(value: number): void {
      const clamped = Math.min(100, Math.max(progressValueRef.current, value))
      progressTargetRef.current = clamped
      if (typeof requestAnimationFrame === 'undefined') {
        progressValueRef.current = clamped
        setProgress(clamped)
        return
      }
      if (progressFrameRef.current === null) {
        progressFrameRef.current = requestAnimationFrame(animateProgress)
      }
    },
    [animateProgress],
  )

  useEffect(
    function cleanupProgressAnimation(): () => void {
      return stopProgressAnimation
    },
    [stopProgressAnimation],
  )

  const performUpload = useCallback(
    async ({ files, date }: PerformUploadInput) => {
      const controller = new AbortController()
      abortControllerRef.current = controller

      const onBegin = () => {
        stopProgressAnimation()
        progressValueRef.current = 0
        progressTargetRef.current = 0
        setIsUploading(true)
        setProgress(0)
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
    [onAuthenticated, setProgressTarget, stopProgressAnimation, t],
  )

  const cancelUpload = useCallback(function cancelUpload(): void {
    abortControllerRef.current?.abort()
  }, [])

  const resetUpload = useCallback(
    function resetUpload(): void {
      stopProgressAnimation()
      progressValueRef.current = 0
      progressTargetRef.current = 0
      setProgress(0)
      setUploadStatus(null)
      setCurrentFileName(null)
    },
    [stopProgressAnimation],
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
