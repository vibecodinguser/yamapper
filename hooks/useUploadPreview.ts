import { useEffect, useRef, useState } from 'react'
import type { SelectedFileEntry } from '@/hooks/usePolygonSelection'
import { type CrsReport, type CrsSelection, crsSelectionKey } from '@/lib/crs'
import type { ProcessResult } from '@/lib/nmap_index'
import {
  buildUploadPreviewShapes,
  summarizeProcessResult,
  type UploadFilePreview,
  type UploadPreviewShape,
} from '@/lib/upload_preview'
import { getPreviewConversion, loadPreviewConversion } from '@/lib/upload_preview_cache'

export type FilePreviewState =
  | { status: 'loading' }
  | {
      status: 'ready'
      summary: UploadFilePreview
      shapes: UploadPreviewShape[]
      crs?: CrsReport
    }
  | { status: 'error'; message: string }

type PreviewTask = {
  key: string
  cancelled: boolean
  controller: AbortController
}

const EMPTY_CRS_SELECTIONS: Record<string, CrsSelection> = {}

const buildReadyState = (result: ProcessResult): FilePreviewState => {
  const summary = summarizeProcessResult(result)
  return {
    status: 'ready',
    summary,
    shapes: buildUploadPreviewShapes(result, summary.bounds),
    crs: result.crs,
  }
}

const loadFilePreview = async (
  file: File,
  crs?: CrsSelection,
  signal?: AbortSignal,
): Promise<FilePreviewState> => {
  const cached = getPreviewConversion(file, crs)
  if (cached) {
    return buildReadyState(cached)
  }

  try {
    const convertResult = await loadPreviewConversion(file, crs, signal)
    if (!convertResult.ok) {
      return { status: 'error', message: convertResult.error.message }
    }
    return buildReadyState(convertResult.value)
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
    }
  }
}

/**
 * Локальный предпросмотр выбранных файлов.
 *
 * Конвертирует файлы в памяти (без обращений к Яндекс.Диску) и складывает
 * результат в кэш для повторного использования при загрузке. Выбранная
 * система координат входит в ключ кэша: смена CRS пересчитывает только этот
 * файл.
 */
export function useUploadPreview(
  selectedFiles: SelectedFileEntry[],
  crsSelections: Record<string, CrsSelection> = EMPTY_CRS_SELECTIONS,
): {
  previews: Record<string, FilePreviewState>
} {
  const [previews, setPreviews] = useState<Record<string, FilePreviewState>>({})
  const tasksRef = useRef(new Map<string, PreviewTask>())
  const previewKeysRef = useRef(new Map<string, string>())

  useEffect(
    function computePreviews() {
      const validEntries = selectedFiles.filter((entry) => entry.error === null)
      const desired = new Map<
        string,
        { entry: SelectedFileEntry; crs: CrsSelection | undefined; key: string }
      >()
      for (const entry of validEntries) {
        const crs = crsSelections[entry.id]
        desired.set(entry.id, { entry, crs, key: crsSelectionKey(crs) })
      }

      for (const [id, task] of tasksRef.current) {
        const target = desired.get(id)
        if (!target || target.key !== task.key) {
          task.cancelled = true
          task.controller.abort()
          tasksRef.current.delete(id)
        }
      }

      const staleIds = new Set<string>()
      for (const id of [...previewKeysRef.current.keys()]) {
        const target = desired.get(id)
        if (!target || target.key !== previewKeysRef.current.get(id)) {
          previewKeysRef.current.delete(id)
          staleIds.add(id)
        }
      }

      setPreviews((current) => {
        let changed = false
        const next: Record<string, FilePreviewState> = {}
        for (const [id, state] of Object.entries(current)) {
          if (desired.has(id) && !staleIds.has(id)) {
            next[id] = state
          } else {
            changed = true
          }
        }
        for (const id of desired.keys()) {
          if (!next[id]) {
            next[id] = { status: 'loading' }
            changed = true
          }
        }
        return changed ? next : current
      })

      for (const [id, target] of desired) {
        if (tasksRef.current.has(id)) continue
        const task: PreviewTask = {
          key: target.key,
          cancelled: false,
          controller: new AbortController(),
        }
        tasksRef.current.set(id, task)
        void loadFilePreview(target.entry.file, target.crs, task.controller.signal).then(
          (state) => {
            if (task.cancelled || tasksRef.current.get(id) !== task) return
            previewKeysRef.current.set(id, target.key)
            setPreviews((current) => ({ ...current, [id]: state }))
          },
        )
      }
    },
    [selectedFiles, crsSelections],
  )

  useEffect(() => {
    const tasks = tasksRef.current
    const previewKeys = previewKeysRef.current
    return () => {
      for (const task of tasks.values()) {
        task.cancelled = true
        task.controller.abort()
      }
      tasks.clear()
      previewKeys.clear()
    }
  }, [])

  return { previews }
}
