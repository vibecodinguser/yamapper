import { useCallback, useEffect, useRef, useState } from 'react'
import { browser } from 'wxt/browser'
import { useLocale } from '@/hooks/useLocale'
import { useSmoothProgress } from '@/hooks/useSmoothProgress'
import type { CrsSelection } from '@/lib/crs'
import { normalizeDisplayTargetDate } from '@/lib/date_format'
import { invalidateOccupiedDatesCache } from '@/lib/occupied_dates_cache'
import { ensureUploadAuth } from '@/lib/upload/auth_flow'
import {
  buildUploadDedupeKey,
  discardUploadJobFiles,
  requestAcknowledgeUploadJob,
  requestCancelUploadJob,
  requestEnqueueUploadJob,
  requestUploadQueueState,
  saveFilesForUploadJob,
  UPLOAD_QUEUE_POLL_INTERVAL_MS,
} from '@/lib/upload/queue_client'
import type { UploadJobSnapshot } from '@/lib/upload/queue_protocol'
import type { UndoUploadResult, UploadStatus } from '@/lib/upload/types'
import {
  GET_LAST_UPLOAD_BATCH_ACTION,
  UNDO_LAST_UPLOAD_ACTION,
  type UploadBatchSummary,
} from '@/lib/upload_history'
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
  const activeJobIdRef = useRef<string | null>(null)
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const mountedRef = useRef(true)
  const cancelBeforeEnqueueRef = useRef(false)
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

  const stopPolling = useCallback(function stopPolling(): void {
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }, [])

  const finishUploadSession = useCallback(
    function finishUploadSession(status: UploadStatus): void {
      setCurrentFileName(null)
      setProgressTarget(100)
      setUploadStatus(status)
      activeJobIdRef.current = null
      stopPolling()
      if (!mountedRef.current) {
        isUploadingRef.current = false
        return
      }
      endUploadSession({ isUploadingRef, onEnd: () => setIsUploading(false) })
    },
    [setProgressTarget, stopPolling],
  )

  const applyTerminalJob = useCallback(
    function applyTerminalJob(job: UploadJobSnapshot): void {
      const result = job.result
      if (result) {
        const status = result.batch ? { ...result.status, batch: result.batch } : result.status
        if (result.ok) {
          invalidateOccupiedDatesCache()
          if (result.batch) setLastBatch(result.batch)
        }
        finishUploadSession(status)
      } else {
        finishUploadSession({
          level: job.status === 'done' ? 'success' : 'error',
          message: job.status === 'done' ? t('upload.uploadComplete') : t('upload.uploadError'),
        })
      }
      void requestAcknowledgeUploadJob(job.id)
    },
    [finishUploadSession, t],
  )

  const pollActiveQueue = useCallback(
    async function pollActiveQueue(): Promise<void> {
      if (!mountedRef.current) return
      const state = await requestUploadQueueState()
      if (!mountedRef.current || !state) return

      if (state.active) {
        activeJobIdRef.current = state.active.id
        setCurrentFileName(state.active.currentFileName)
        setProgressTarget(state.active.progress)
        return
      }

      if (state.lastResult) {
        applyTerminalJob(state.lastResult)
        return
      }

      if (activeJobIdRef.current) {
        finishUploadSession({ level: 'info', message: t('upload.cancelled') })
      }
    },
    [applyTerminalJob, finishUploadSession, setProgressTarget, t],
  )

  const startPolling = useCallback(
    function startPolling(): void {
      if (pollTimerRef.current !== null) return
      pollTimerRef.current = setInterval(() => {
        void pollActiveQueue()
      }, UPLOAD_QUEUE_POLL_INTERVAL_MS)
    },
    [pollActiveQueue],
  )

  useEffect(
    function loadUploadHistoryAndRestoreQueueOnOpen() {
      mountedRef.current = true
      void loadLastBatch()

      const restoreQueue = async (): Promise<void> => {
        const state = await requestUploadQueueState()
        if (!mountedRef.current || !state) return
        if (state.active) {
          isUploadingRef.current = true
          setIsUploading(true)
          resetProgress()
          setUploadStatus(null)
          activeJobIdRef.current = state.active.id
          setCurrentFileName(state.active.currentFileName)
          setProgressTarget(state.active.progress)
          startPolling()
          return
        }
        if (state.lastResult) {
          applyTerminalJob(state.lastResult)
        }
      }
      void restoreQueue()

      return () => {
        mountedRef.current = false
        stopPolling()
      }
    },
    [applyTerminalJob, loadLastBatch, resetProgress, setProgressTarget, startPolling, stopPolling],
  )

  const performUpload = useCallback(
    async ({ files, date, crsByFile }: PerformUploadInput) => {
      if (isUploadingRef.current) return

      const onBegin = () => {
        resetProgress()
        setIsUploading(true)
        setUploadStatus(null)
        setCurrentFileName(null)
      }

      const started = await beginUploadSession({ isUploadingRef, onBegin })
      if (!started) return

      cancelBeforeEnqueueRef.current = false
      let targetDate: string | undefined
      try {
        targetDate = normalizeDisplayTargetDate(date)
      } catch {
        finishUploadSession({
          level: 'error',
          message: t('common.invalidDateFormat'),
        })
        return
      }

      const auth = await ensureUploadAuth({ onAuthenticated })
      if (!auth.ok) {
        finishUploadSession({
          level: 'error',
          message: auth.message,
          ...(auth.code ? { code: auth.code } : {}),
          fileResults: files.map((file) => ({ name: file.name, ok: false, message: auth.message })),
        })
        return
      }

      if (cancelBeforeEnqueueRef.current) {
        finishUploadSession({ level: 'info', message: t('upload.cancelled') })
        return
      }

      const jobId = crypto.randomUUID()
      const rawDate = targetDate ?? date
      try {
        await saveFilesForUploadJob(
          jobId,
          files.map((file) => ({
            name: file.name,
            file,
            crs: crsByFile?.get(file),
          })),
        )
      } catch {
        finishUploadSession({ level: 'error', message: t('upload.uploadError') })
        return
      }

      if (cancelBeforeEnqueueRef.current) {
        await discardUploadJobFiles(jobId)
        finishUploadSession({ level: 'info', message: t('upload.cancelled') })
        return
      }

      const response = await requestEnqueueUploadJob({
        jobId,
        rawDate,
        dedupeKey: buildUploadDedupeKey(rawDate, files),
        fileNames: files.map((file) => file.name),
        locale,
      })
      if (!response.ok) {
        await discardUploadJobFiles(jobId)
        finishUploadSession({ level: 'error', message: t('upload.uploadError') })
        return
      }

      const job = response.job
      if (job.status === 'queued' || job.status === 'running') {
        activeJobIdRef.current = job.id
        setCurrentFileName(job.currentFileName)
        setProgressTarget(job.progress)
        startPolling()
        return
      }
      applyTerminalJob(job)
    },
    [
      applyTerminalJob,
      finishUploadSession,
      locale,
      onAuthenticated,
      resetProgress,
      setProgressTarget,
      startPolling,
      t,
    ],
  )

  const cancelUpload = useCallback(
    function cancelUpload(): void {
      if (!isUploadingRef.current) return
      const jobId = activeJobIdRef.current
      if (!jobId) {
        cancelBeforeEnqueueRef.current = true
        return
      }
      void requestCancelUploadJob(jobId).then((response) => {
        if (!mountedRef.current) return
        if (response.ok && response.job && response.job.status === 'cancelled') {
          applyTerminalJob(response.job)
        }
      })
    },
    [applyTerminalJob],
  )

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
            ...(response.removedCount !== undefined ? { removedCount: response.removedCount } : {}),
            ...(response.batch ? { batch: response.batch } : {}),
          })
          await loadLastBatch()
        } else {
          setUploadStatus({
            level: 'error',
            kind: 'undo',
            message: response?.message ?? t('upload.undoFailed'),
            ...(response?.code ? { code: response.code } : {}),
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
