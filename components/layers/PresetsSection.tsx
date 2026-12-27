import { type FormEvent, useState } from 'react'
import { useTranslate } from '@/hooks/useLocale'
import type { LayerPreset } from '@/lib/layers/model'

type PresetsSectionProps = {
  presets: readonly LayerPreset[]
  builtinPresets: readonly LayerPreset[]
  notice: string | null
  onSave: (name: string) => void
  onApply: (presetId: string) => void
  onDelete: (presetId: string) => void
}

export const PresetsSection = ({
  presets,
  builtinPresets,
  notice,
  onSave,
  onApply,
  onDelete,
}: PresetsSectionProps) => {
  const t = useTranslate()
  const [name, setName] = useState('')

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    onSave(name.trim() || t('layers.defaultPresetName'))
    setName('')
  }

  return (
    <section className="layers-section" aria-labelledby="layers-presets-title">
      <h2 id="layers-presets-title" className="layers-section__title">
        {t('layers.presetsTitle')}
      </h2>
      {builtinPresets.length > 0 ? (
        <>
          <h3 className="layers-subsection-title">{t('layers.builtinTitle')}</h3>
          <p className="layers-hint">{t('layers.builtinHint')}</p>
          <ul className="layers-presets">
            {builtinPresets.map((preset) => (
              <li key={preset.id} className="layers-preset">
                <div className="layers-preset__info">
                  <span className="layers-preset__name">{preset.name}</span>
                  <span className="layers-preset__meta">
                    {t('layers.presetCount', { count: preset.layers.length })}
                  </span>
                </div>
                <div className="layers-preset__actions">
                  <button
                    type="button"
                    className="layers-button layers-button--small"
                    aria-label={t('layers.applyPresetAria', { name: preset.name })}
                    onClick={() => onApply(preset.id)}
                  >
                    {t('layers.applyPreset')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <form className="layers-preset-form" onSubmit={handleSubmit}>
        <input
          type="text"
          value={name}
          placeholder={t('layers.presetNamePlaceholder')}
          aria-label={t('layers.presetNamePlaceholder')}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="layers-button">
          {t('layers.savePreset')}
        </button>
      </form>
      {notice ? (
        <p className="layers-notice" role="status">
          {notice}
        </p>
      ) : null}
      {presets.length === 0 ? (
        <p className="layers-hint">{t('layers.presetsEmpty')}</p>
      ) : (
        <ul className="layers-presets">
          {presets.map((preset) => (
            <li key={preset.id} className="layers-preset">
              <div className="layers-preset__info">
                <span className="layers-preset__name">{preset.name}</span>
                <span className="layers-preset__meta">
                  {t('layers.presetCount', { count: preset.layers.length })}
                </span>
              </div>
              <div className="layers-preset__actions">
                <button
                  type="button"
                  className="layers-button layers-button--small"
                  aria-label={t('layers.applyPresetAria', { name: preset.name })}
                  onClick={() => onApply(preset.id)}
                >
                  {t('layers.applyPreset')}
                </button>
                <button
                  type="button"
                  className="layers-button layers-button--small layers-button--danger"
                  aria-label={t('layers.deletePresetAria', { name: preset.name })}
                  onClick={() => onDelete(preset.id)}
                >
                  {t('layers.deletePreset')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
