import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslate } from '@/hooks/useLocale'
import { isAllowedFile } from '@/lib/formats'
import type { UploadStatus } from '@/lib/upload_logs'

export type SelectedFileEntry = {
  id: string
  file: File
  error: string | null
}

type UsePolygonSelectionOptions = {
  uploadStatus: UploadStatus | null
  onFilesAdded?: () => void
}

type PolygonSelection = {
  selectedFiles: SelectedFileEntry[]
  selectionNotice: string | null
  hasFiles: boolean
  hasInvalidFiles: boolean
  addFiles: (incomingFiles: File[]) => SelectedFileEntry[]
  removeFile: (id: string) => void
  clearFiles: () => void
  clearNotice: () => void
}

function getFileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`
}

export function usePolygonSelection({
  uploadStatus,
  onFilesAdded,
}: UsePolygonSelectionOptions): PolygonSelection {
  const t = useTranslate()
  const nextFileIdRef = useRef(0)
  const [selectedFiles, setSelectedFiles] = useState<SelectedFileEntry[]>([])
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null)

  const validateFile = useCallback(
    function validateFile(file: File): string | null {
      if (file.size === 0) {
        return t('upload.emptyFile')
      }
      if (!isAllowedFile(file.name)) {
        return t('upload.unsupportedFileType')
      }
      return null
    },
    [t],
  )

  const addFiles = useCallback(
    function addFiles(incomingFiles: File[]): SelectedFileEntry[] {
      if (incomingFiles.length === 0) {
        return []
      }

      const knownKeys = new Set(selectedFiles.map((entry) => getFileKey(entry.file)))
      const additions: SelectedFileEntry[] = []
      const duplicateNames: string[] = []

      for (const file of incomingFiles) {
        const key = getFileKey(file)
        if (knownKeys.has(key)) {
          duplicateNames.push(file.name)
          continue
        }
        knownKeys.add(key)
        additions.push({
          id: String(nextFileIdRef.current),
          file,
          error: validateFile(file),
        })
        nextFileIdRef.current += 1
      }

      if (duplicateNames.length > 0) {
        setSelectionNotice(t('upload.duplicateFile', { file: duplicateNames.join(', ') }))
      } else {
        setSelectionNotice(null)
      }

      if (additions.length > 0) {
        setSelectedFiles((files) => [...files, ...additions])
        onFilesAdded?.()
      }

      return additions
    },
    [onFilesAdded, selectedFiles, t, validateFile],
  )

  const removeFile = useCallback(function removeFile(id: string): void {
    setSelectedFiles((files) => files.filter((entry) => entry.id !== id))
    setSelectionNotice(null)
  }, [])

  const clearFiles = useCallback(function clearFiles(): void {
    setSelectedFiles([])
    setSelectionNotice(null)
  }, [])

  const clearNotice = useCallback(function clearNotice(): void {
    setSelectionNotice(null)
  }, [])

  useEffect(
    function clearUploadedFiles(): void {
      if (!uploadStatus || uploadStatus.kind === 'undo') {
        return
      }

      if (uploadStatus.fileResults && uploadStatus.fileResults.length > 0) {
        const failedNames = new Set(
          uploadStatus.fileResults.filter((result) => !result.ok).map((result) => result.name),
        )
        setSelectedFiles((files) => files.filter((entry) => failedNames.has(entry.file.name)))
        return
      }

      if (uploadStatus.level === 'success') {
        setSelectedFiles([])
      }
    },
    [uploadStatus],
  )

  return {
    selectedFiles,
    selectionNotice,
    hasFiles: selectedFiles.length > 0,
    hasInvalidFiles: selectedFiles.some((entry) => entry.error !== null),
    addFiles,
    removeFile,
    clearFiles,
    clearNotice,
  }
}
