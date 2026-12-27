import { useRef } from 'react'
import { useTranslate } from '@/hooks/useLocale'
import { ACCEPTED_FORMATS } from '@/lib/formats'

type LocalLayerFormProps = {
  busy: boolean
  error: string | null
  onPickFile: (file: File) => void
}

export const LocalLayerForm = ({ busy, error, onPickFile }: LocalLayerFormProps) => {
  const t = useTranslate()
  const inputRef = useRef<HTMLInputElement>(null)

  const handleChange = (fileList: FileList | null): void => {
    const file = fileList?.[0]
    if (inputRef.current) inputRef.current.value = ''
    if (file) onPickFile(file)
  }

  return (
    <section className="layers-section" aria-labelledby="layers-local-title">
      <h2 id="layers-local-title" className="layers-section__title">
        {t('layers.addLocalTitle')}
      </h2>
      <p className="layers-hint">{t('layers.fileHint')}</p>
      <input
        ref={inputRef}
        className="layers-file-input"
        type="file"
        accept={ACCEPTED_FORMATS}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => handleChange(event.target.files)}
      />
      <button
        type="button"
        className="layers-button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? t('layers.converting') : t('layers.chooseFile')}
      </button>
      {error ? (
        <p className="layers-error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  )
}
