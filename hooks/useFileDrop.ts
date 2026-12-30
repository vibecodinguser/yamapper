import { type DragEvent, useState } from 'react'

/** Состояние drag&drop и обработчики для области, принимающей файлы. */
export function useFileDrop(onDropFiles: (files: FileList) => void) {
  const [isDragOver, setIsDragOver] = useState(false)

  const handleDragOver = function handleDragOver(event: DragEvent): void {
    event.preventDefault()
    setIsDragOver(true)
  }

  const handleDragLeave = function handleDragLeave(event: DragEvent): void {
    event.preventDefault()
    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
      setIsDragOver(false)
    }
  }

  const handleDrop = function handleDrop(event: DragEvent): void {
    event.preventDefault()
    event.stopPropagation()
    setIsDragOver(false)
    onDropFiles(event.dataTransfer.files)
  }

  return { isDragOver, handleDragOver, handleDragLeave, handleDrop }
}
