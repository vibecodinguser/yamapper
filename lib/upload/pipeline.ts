import type { CrsSelection } from '@/lib/crs'
import { normalizeDisplayTargetDate } from '@/lib/date_format'
import { isAllowedFile } from '@/lib/formats'
import type { TranslateFn } from '@/lib/i18n'
import { invalidateOccupiedDatesCache } from '@/lib/occupied_dates_cache'
import {
  resolveReloadAfterUploadPreference,
  triggerEditorReloadIfNeeded,
} from '@/lib/reload_after_upload'
import { hasUploadableObjects } from '@/lib/upload_geometry'
import type { UploadBatchSummary } from '@/lib/upload_history'
import { loadPreviewConversion } from '@/lib/upload_preview_cache'
import { buildExpiredSessionLogs, hasUploadAuthError } from './auth_flow'
import { createUploadLog, deriveUploadStatus } from './logs'
import { defaultEnsureAuth, defaultUploadProcessedFiles } from './pipeline_adapters'
import { UPLOAD_PROGRESS } from './progress'
import type {
  ProcessedFileInput,
  UploadAuthResult,
  UploadFileResult,
  UploadGeometrySummary,
  UploadLogEntry,
  UploadStatus,
} from './types'

export * from './pipeline_adapters'
export { UPLOAD_PROGRESS } from './progress'

export type UploadPipelineDependencies = {
  ensureAuth: (input: { onAuthenticated?: () => void }) => Promise<UploadAuthResult>
  uploadProcessedFiles: (input: {
    processed: ProcessedFileInput[]
    targetDate?: string
  }) => Promise<{
    logs?: UploadLogEntry[]
    ok?: boolean
    batch?: UploadBatchSummary
    appendedToExistingDate?: boolean
  }>
  invalidateCache: () => void
  triggerReload: (input: { reloadAfterUpload: boolean; uploadOk?: boolean }) => Promise<void>
  getReloadPreference: () => Promise<boolean>
  /** Завершение протухшей сессии; по умолчанию — сообщение logout в фон. */
  expireSession?: () => Promise<void>
  t: TranslateFn
}

export type ExecuteUploadPipelineInput = {
  files: File[]
  /** Система координат для файлов, где пользователь выбрал её вручную. */
  crsByFile?: ReadonlyMap<File, CrsSelection>
  rawDate: string
  onProgress?: (percent: number) => void
  onCurrentFileChange?: (fileName: string | null) => void
  signal?: AbortSignal
  onAuthenticated?: () => void
  deps?: Partial<UploadPipelineDependencies>
}

export type UploadPipelineResult = {
  ok: boolean
  status: UploadStatus
  logs: UploadLogEntry[]
  /** Партия, сохранённая в истории после успешной загрузки. */
  batch?: UploadBatchSummary
}

function startUploadProgressTicker(onProgress: (percent: number) => void): () => void {
  let uploadProgress: number = UPLOAD_PROGRESS.uploadStart
  const ticker = setInterval(() => {
    const ceiling = UPLOAD_PROGRESS.uploadTickCeiling
    if (uploadProgress < ceiling) {
      uploadProgress = Math.min(
        ceiling,
        uploadProgress + Math.max(0.5, (ceiling - uploadProgress) * 0.12),
      )
      onProgress(uploadProgress)
    }
  }, UPLOAD_PROGRESS.uploadTickIntervalMs)
  return () => clearInterval(ticker)
}

function applyUploadOutcomeToFileResults(
  fileResults: UploadFileResult[],
  processedIndexes: number[],
  uploadOk: boolean,
  failureMessage: string,
): void {
  for (const resultIndex of processedIndexes) {
    fileResults[resultIndex].ok = uploadOk
    if (!uploadOk) {
      fileResults[resultIndex].message = failureMessage
    }
  }
}

function buildFinalUploadStatus({
  t,
  uploadOk,
  processedCount,
  derivedStatus,
  fileResults,
  geometrySummary,
  appendedToExistingDate,
}: {
  t: TranslateFn
  uploadOk: boolean
  processedCount: number
  derivedStatus: UploadStatus
  fileResults: UploadFileResult[]
  geometrySummary?: UploadGeometrySummary
  appendedToExistingDate?: boolean
}): UploadStatus {
  const extra: Partial<UploadStatus> = {
    ...(uploadOk && geometrySummary ? { geometrySummary } : {}),
    ...(uploadOk && appendedToExistingDate ? { appendedToExistingDate: true } : {}),
  }
  const failedCount = fileResults.filter((result) => !result.ok).length
  if (uploadOk && failedCount > 0) {
    return {
      level: 'success',
      message: t('upload.partialComplete', {
        uploaded: processedCount,
        failed: failedCount,
      }),
      fileResults,
      ...extra,
    }
  }
  return {
    ...derivedStatus,
    fileResults,
    ...extra,
  }
}

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'AbortError' || error.message === 'Aborted')

export const executeUploadPipeline = async ({
  files,
  crsByFile,
  rawDate,
  onProgress = () => {},
  onCurrentFileChange = () => {},
  signal,
  onAuthenticated,
  deps,
}: ExecuteUploadPipelineInput): Promise<UploadPipelineResult> => {
  const t = deps?.t ?? (((k: string) => k) as TranslateFn)
  const ensureAuth = deps?.ensureAuth ?? defaultEnsureAuth
  const uploadProcessedFiles = deps?.uploadProcessedFiles ?? defaultUploadProcessedFiles
  const invalidateCache = deps?.invalidateCache ?? invalidateOccupiedDatesCache
  const triggerReload = deps?.triggerReload ?? triggerEditorReloadIfNeeded
  const getReloadPreference = deps?.getReloadPreference ?? resolveReloadAfterUploadPreference

  const logs: UploadLogEntry[] = []
  const fileResults: UploadFileResult[] = files.map((file) => ({ name: file.name, ok: false }))

  const cancelled = (): UploadPipelineResult => {
    onCurrentFileChange(null)
    return {
      ok: false,
      status: { level: 'info', message: t('upload.cancelled') },
      logs,
    }
  }

  const isCancelled = (): boolean => signal?.aborted === true

  let targetDate: string | undefined
  try {
    targetDate = normalizeDisplayTargetDate(rawDate)
  } catch {
    const errorStatus: UploadStatus = {
      level: 'error',
      message: t('common.invalidDateFormat'),
    }
    return { ok: false, status: errorStatus, logs }
  }

  if (isCancelled()) return cancelled()

  onProgress(UPLOAD_PROGRESS.authStart)
  const auth = await ensureAuth({ onAuthenticated })
  if (isCancelled()) return cancelled()
  if (!auth.ok) {
    onProgress(UPLOAD_PROGRESS.complete)
    for (const result of fileResults) {
      result.message = auth.message
    }
    const authStatus: UploadStatus = {
      level: 'error',
      message: auth.message,
      ...(auth.code ? { code: auth.code } : {}),
      fileResults,
    }
    return { ok: false, status: authStatus, logs }
  }

  const conversionSpan = UPLOAD_PROGRESS.conversionEnd - UPLOAD_PROGRESS.conversionStart
  const processedFiles: ProcessedFileInput[] = []
  const processedIndexes: number[] = []

  for (let index = 0; index < files.length; index += 1) {
    if (isCancelled()) return cancelled()
    const file = files[index]
    if (!isAllowedFile(file.name)) {
      const unsupportedMsg = t('upload.unsupportedFormat', { file: file.name })
      logs.push(createUploadLog('error', `✗ ${unsupportedMsg}`))
      fileResults[index].message = unsupportedMsg
      continue
    }

    onCurrentFileChange(file.name)
    onProgress(
      UPLOAD_PROGRESS.conversionStart + Math.round((conversionSpan * index) / files.length),
    )
    logs.push(createUploadLog('info', t('upload.processing', { file: file.name })))

    let convertResult: Awaited<ReturnType<typeof loadPreviewConversion>>
    try {
      convertResult = await loadPreviewConversion(file, crsByFile?.get(file), signal)
    } catch (error: unknown) {
      if (isCancelled() || isAbortError(error)) return cancelled()
      throw error
    }
    if (isCancelled()) return cancelled()

    if (!convertResult.ok) {
      const message = `${file.name}: ${convertResult.error.message}`
      logs.push(createUploadLog('error', `✗ ${message}`))
      fileResults[index].message = message
      continue
    }

    logs.push(createUploadLog('success', `✓ ${t('upload.converted', { file: file.name })}`))
    if (!hasUploadableObjects(convertResult.value)) {
      const blockedCount = convertResult.value.validation?.blockedObjectCount ?? 0
      const reason = blockedCount > 0 ? t('upload.geometryBlockedAll') : t('upload.noDataToUpload')
      const message = `${file.name}: ${reason}`
      logs.push(createUploadLog('error', `✗ ${message}`))
      fileResults[index].message = message
      continue
    }
    processedFiles.push({
      name: file.name,
      result: convertResult.value,
    })
    processedIndexes.push(index)
  }

  onCurrentFileChange(null)
  onProgress(UPLOAD_PROGRESS.conversionEnd)
  if (isCancelled()) return cancelled()

  if (processedFiles.length === 0) {
    const failureStatus = deriveUploadStatus(logs)
    return {
      ok: false,
      status: {
        level: 'error',
        message: failureStatus.message,
        fileResults,
      },
      logs,
    }
  }

  onProgress(UPLOAD_PROGRESS.uploadStart)
  const reloadAfterUpload = await getReloadPreference()
  if (isCancelled()) return cancelled()

  const stopUploadProgress = startUploadProgressTicker(onProgress)

  let uploadResponse: {
    logs?: UploadLogEntry[]
    ok?: boolean
    batch?: UploadBatchSummary
    appendedToExistingDate?: boolean
  }
  try {
    uploadResponse = await uploadProcessedFiles({ processed: processedFiles, targetDate })
  } finally {
    stopUploadProgress()
  }
  const uploadLogs = uploadResponse.logs ?? []

  let mergedLogs: UploadLogEntry[]
  if (hasUploadAuthError(uploadLogs)) {
    mergedLogs = await buildExpiredSessionLogs({
      priorLogs: logs,
      uploadLogs,
      expireSession: deps?.expireSession,
    })
  } else {
    mergedLogs = [...logs, ...uploadLogs]
  }

  onProgress(UPLOAD_PROGRESS.complete)

  const uploadStatus = deriveUploadStatus(mergedLogs)
  const uploadOk = Boolean(uploadResponse.ok)
  applyUploadOutcomeToFileResults(fileResults, processedIndexes, uploadOk, uploadStatus.message)

  if (uploadResponse.ok) {
    invalidateCache()
  }

  await triggerReload({ reloadAfterUpload, uploadOk: uploadResponse.ok })

  let splitCount = 0
  let blockedCount = 0
  for (const item of processedFiles) {
    splitCount += item.result.validation?.splitObjectCount ?? 0
    blockedCount += item.result.validation?.blockedObjectCount ?? 0
  }
  const geometrySummary: UploadGeometrySummary | undefined =
    splitCount > 0 || blockedCount > 0 ? { splitCount, blockedCount } : undefined

  const status = buildFinalUploadStatus({
    t,
    uploadOk,
    processedCount: processedFiles.length,
    derivedStatus: uploadStatus,
    fileResults,
    geometrySummary,
    appendedToExistingDate: uploadResponse.appendedToExistingDate,
  })

  return {
    ok: uploadOk,
    status,
    logs: mergedLogs,
    batch: uploadOk ? uploadResponse.batch : undefined,
  }
}
