import { useEffect, useRef, useState } from 'react'
import type { SelectedFileEntry } from '@/hooks/usePolygonSelection'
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
  | { status: 'ready'; summary: UploadFilePreview; shapes: UploadPreviewShape[] }
  | { status: 'error'; message: string }

type PreviewTask = {
  cancelled: boolean
}

const buildReadyState = (result: ProcessResult): FilePreviewState => {
  const summary = summarizeProcessResult(result)
  return {
    status: 'ready',
    summary,
    shapes: buildUploadPreviewShapes(result, summary.bounds),
  }
}

const loadFilePreview = async (file: File): Promise<FilePreviewState> => {
  const cached = getPreviewConversion(file)
  if (cached) {
    return buildReadyState(cached)
  }

  try {
    const convertResult = await loadPreviewConversion(file)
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
 * результат в кэш для повторного использования при загрузке.
 */
export function useUploadPreview(selectedFiles: SelectedFileEntry[]): {
  previews: Record<string, FilePreviewState>
} {
  const [previews, setPreviews] = useState<Record<string, FilePreviewState>>({})
  const tasksRef = useRef(new Map<string, PreviewTask>())

  useEffect(
    function computePreviews() {
      const validEntries = selectedFiles.filter((entry) => entry.error === null)
      const activeIds = new Set(validEntries.map((entry) => entry.id))

      for (const [id, task] of tasksRef.current) {
        if (!activeIds.has(id)) {
          task.cancelled = true
          tasksRef.current.delete(id)
        }
      }

      setPreviews((current) => {
        let changed = false
        const next: Record<string, FilePreviewState> = {}
        for (const [id, state] of Object.entries(current)) {
          if (activeIds.has(id)) {
            next[id] = state
          } else {
            changed = true
          }
        }
        for (const entry of validEntries) {
          if (!next[entry.id]) {
            next[entry.id] = { status: 'loading' }
            changed = true
          }
        }
        return changed ? next : current
      })

      for (const entry of validEntries) {
        if (tasksRef.current.has(entry.id)) continue
        const task: PreviewTask = { cancelled: false }
        tasksRef.current.set(entry.id, task)
        void loadFilePreview(entry.file).then((state) => {
          if (task.cancelled) return
          setPreviews((current) => ({ ...current, [entry.id]: state }))
        })
      }
    },
    [selectedFiles],
  )

  useEffect(() => {
    const tasks = tasksRef.current
    return () => {
      for (const task of tasks.values()) {
        task.cancelled = true
      }
      tasks.clear()
    }
  }, [])

  return { previews }
}
