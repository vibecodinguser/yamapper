import type { ChangeEvent, RefObject } from 'react'
import { ACCEPTED_FORMATS } from '@/lib/formats'

type UploadFileInputProps = {
  inputRef: RefObject<HTMLInputElement | null>
  ariaLabel: string
  disabled?: boolean
  onFilesSelected: (fileList: FileList | null) => void
}

/** Скрытое поле выбора файлов формы загрузки. */
export const UploadFileInput = ({
  inputRef,
  ariaLabel,
  disabled = false,
  onFilesSelected,
}: UploadFileInputProps) => {
  const handleChange = function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    onFilesSelected(event.target.files)
    event.target.value = ''
  }

  return (
    <input
      ref={inputRef}
      id="polygon-file-input"
      type="file"
      accept={ACCEPTED_FORMATS}
      multiple
      hidden
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={handleChange}
    />
  )
}
