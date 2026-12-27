import { useCallback, useEffect, useState } from 'react'
import { browser } from 'wxt/browser'
import { useLocale } from '@/hooks/useLocale'
import {
  GEOMETRY_CLIPBOARD_STORAGE_KEY,
  GET_LAST_MASS_OPERATION_ACTION,
  MASS_DUPLICATE_BATCH_ACTION,
  MASS_PASTE_BATCH_ACTION,
  MASS_SHIFT_BATCH_ACTION,
  type MassOperationResult,
  type MassOperationSummary,
  normalizeGeometryClipboard,
  readGeometryClipboard,
  UNDO_MASS_OPERATION_ACTION,
  type UndoMassOperationResult,
} from '@/lib/geometry_clipboard'

export type MassOperationAction = 'shift' | 'duplicate' | 'paste' | 'undo'

export type MassOperationStatus = {
  level: 'success' | 'error'
  message: string
}

export type MassOperationsState = {
  lastOperation: MassOperationSummary | null
  runningAction: MassOperationAction | null
  status: MassOperationStatus | null
  hasClipboard: boolean
  shift: (dx: number, dy: number) => Promise<void>
  duplicate: (dx: number, dy: number) => Promise<void>
  paste: (dx: number, dy: number) => Promise<void>
  undo: () => Promise<void>
}

type LastOperationResponse = {
  ok?: boolean
  operation?: MassOperationSummary | null
}

export const useMassOperations = (batchId: string | null | undefined): MassOperationsState => {
  const { locale, t } = useLocale()
  const [lastOperation, setLastOperation] = useState<MassOperationSummary | null>(null)
  const [runningAction, setRunningAction] = useState<MassOperationAction | null>(null)
  const [status, setStatus] = useState<MassOperationStatus | null>(null)
  const [hasClipboard, setHasClipboard] = useState(false)

  const loadLastOperation = useCallback(
    async function loadLastOperation(): Promise<void> {
      if (!batchId) {
        setLastOperation(null)
        return
      }
      try {
        const response = (await browser.runtime.sendMessage({
          action: GET_LAST_MASS_OPERATION_ACTION,
          batchId,
        })) as LastOperationResponse | undefined
        const operation = response?.ok ? (response.operation ?? null) : null
        setLastOperation(operation && operation.batchId === batchId ? operation : null)
      } catch {
        setLastOperation(null)
      }
    },
    [batchId],
  )

  useEffect(
    function loadLastOperationEffect(): void {
      setStatus(null)
      void loadLastOperation()
    },
    [loadLastOperation],
  )

  useEffect(function clipboardStateEffect(): () => void {
    let active = true
    const apply = (value: unknown): void => {
      if (!active) return
      const clipboard = normalizeGeometryClipboard(value)
      setHasClipboard(Boolean(clipboard && clipboard.parts.length > 0))
    }

    void readGeometryClipboard()
      .then((clipboard) => {
        if (active) setHasClipboard(Boolean(clipboard && clipboard.parts.length > 0))
      })
      .catch(() => {
        if (active) setHasClipboard(false)
      })

    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      area: string,
    ): void => {
      if (area !== 'local' || !(GEOMETRY_CLIPBOARD_STORAGE_KEY in changes)) return
      apply(changes[GEOMETRY_CLIPBOARD_STORAGE_KEY]?.newValue)
    }
    browser.storage.onChanged.addListener(handleStorageChange)

    return () => {
      active = false
      browser.storage.onChanged.removeListener(handleStorageChange)
    }
  }, [])

  const runOperation = useCallback(
    async function runOperation(
      action: Exclude<MassOperationAction, 'undo'>,
      requestAction: string,
      dx: number,
      dy: number,
      fallback: string,
    ): Promise<void> {
      if (!batchId || runningAction !== null) return
      setRunningAction(action)
      setStatus(null)
      try {
        const response = (await browser.runtime.sendMessage({
          action: requestAction,
          batchId,
          dx,
          dy,
          locale,
        })) as MassOperationResult | undefined
        if (response?.ok) {
          setLastOperation(response.operation)
          setStatus({ level: 'success', message: response.message })
        } else {
          setStatus({ level: 'error', message: response?.message || fallback })
        }
      } catch {
        setStatus({ level: 'error', message: fallback })
      } finally {
        setRunningAction(null)
      }
    },
    [batchId, locale, runningAction],
  )

  const shift = useCallback(
    (dx: number, dy: number) =>
      runOperation('shift', MASS_SHIFT_BATCH_ACTION, dx, dy, t('massOps.failed')),
    [runOperation, t],
  )

  const duplicate = useCallback(
    (dx: number, dy: number) =>
      runOperation('duplicate', MASS_DUPLICATE_BATCH_ACTION, dx, dy, t('massOps.failed')),
    [runOperation, t],
  )

  const paste = useCallback(
    (dx: number, dy: number) =>
      runOperation('paste', MASS_PASTE_BATCH_ACTION, dx, dy, t('massOps.failed')),
    [runOperation, t],
  )

  const undo = useCallback(
    async function undo(): Promise<void> {
      if (!batchId || runningAction !== null) return
      setRunningAction('undo')
      setStatus(null)
      try {
        const response = (await browser.runtime.sendMessage({
          action: UNDO_MASS_OPERATION_ACTION,
          operationId: lastOperation?.operationId,
          locale,
        })) as UndoMassOperationResult | undefined
        if (response?.ok) {
          setStatus({ level: 'success', message: response.message })
          await loadLastOperation()
        } else {
          setStatus({ level: 'error', message: response?.message || t('massOps.undoFailed') })
        }
      } catch {
        setStatus({ level: 'error', message: t('massOps.undoFailed') })
      } finally {
        setRunningAction(null)
      }
    },
    [batchId, lastOperation?.operationId, loadLastOperation, locale, runningAction, t],
  )

  return {
    lastOperation,
    runningAction,
    status,
    hasClipboard,
    shift,
    duplicate,
    paste,
    undo,
  }
}
