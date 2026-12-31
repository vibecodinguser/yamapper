import { type FormEvent, useState } from 'react'
import { useTranslate } from '@/hooks/useLocale'

type NspdSearchFormProps = {
  busy: boolean
  error: string | null
  notice: string | null
  onSearch: (query: string) => void
}

/** Секция поиска кадастрового объекта в НСПД. */
export const NspdSearchForm = ({ busy, error, notice, onSearch }: NspdSearchFormProps) => {
  const t = useTranslate()
  const [query, setQuery] = useState('')

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (busy) return
    onSearch(query.trim())
  }

  return (
    <section className="layers-section" aria-labelledby="layers-nspd-title">
      <h2 id="layers-nspd-title" className="layers-section__title">
        {t('layers.nspdSearchTitle')}
      </h2>
      <p className="layers-hint">{t('layers.nspdSearchHint')}</p>
      <form className="layers-search-form" onSubmit={handleSubmit} noValidate>
        <input
          type="text"
          value={query}
          placeholder={t('layers.nspdSearchPlaceholder')}
          aria-label={t('layers.nspdSearchLabel')}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button type="submit" className="layers-button layers-button--primary" disabled={busy}>
          {busy ? t('layers.nspdSearching') : t('layers.nspdSearchAction')}
        </button>
      </form>
      {error ? (
        <p className="layers-error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="layers-notice" role="status">
          {notice}
        </p>
      ) : null}
    </section>
  )
}
