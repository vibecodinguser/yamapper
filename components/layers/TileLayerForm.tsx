import { type FormEvent, useMemo, useState } from 'react'
import { useTranslate } from '@/hooks/useLocale'
import { tileUrlErrorKey } from '@/lib/layers/errors'
import type { WmsCrs, WmsVersion } from '@/lib/layers/model'
import { normalizeWmsVersion, validateWmsConfig, validateXyzTemplate } from '@/lib/layers/tile_url'

export type NewTileLayerInput = {
  kind: 'xyz' | 'wms'
  name: string
  url: string
  wmsLayers?: string
  wmsVersion?: WmsVersion
  wmsFormat?: string
  wmsCrs?: WmsCrs
}

type TileLayerFormProps = {
  onSubmit: (input: NewTileLayerInput) => void
}

type FieldErrors = {
  name?: string
  url?: string
  wmsLayers?: string
  wmsVersion?: string
  wmsFormat?: string
  wmsCrs?: string
}

export const TileLayerForm = ({ onSubmit }: TileLayerFormProps) => {
  const t = useTranslate()
  const [kind, setKind] = useState<'xyz' | 'wms'>('xyz')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [wmsLayers, setWmsLayers] = useState('')
  const [wmsVersion, setWmsVersion] = useState<WmsVersion>('1.1.1')
  const [wmsFormat, setWmsFormat] = useState('image/png')
  const [errors, setErrors] = useState<FieldErrors>({})

  const errorMessages = useMemo(
    function buildErrorMessages() {
      return {
        name: errors.name,
        url: errors.url,
        wmsLayers: errors.wmsLayers,
        wmsVersion: errors.wmsVersion,
        wmsFormat: errors.wmsFormat,
        wmsCrs: errors.wmsCrs,
      }
    },
    [errors],
  )

  const changeKind = (nextKind: 'xyz' | 'wms'): void => {
    setKind(nextKind)
    setErrors({})
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    const nextErrors: FieldErrors = {}
    if (!name.trim()) {
      nextErrors.name = t('layers.errorNameRequired')
    }
    if (kind === 'xyz') {
      const validation = validateXyzTemplate(url)
      if (!validation.ok) {
        nextErrors.url = t(tileUrlErrorKey(validation.code))
      }
    } else {
      const version = normalizeWmsVersion(wmsVersion)
      const validation = validateWmsConfig({
        url,
        layers: wmsLayers,
        version,
        crs: 'EPSG:3857',
        format: wmsFormat,
      })
      if (!validation.ok) {
        const message = t(tileUrlErrorKey(validation.code))
        if (validation.code === 'MISSING_LAYERS') nextErrors.wmsLayers = message
        else if (validation.code === 'EMPTY_FORMAT') nextErrors.wmsFormat = message
        else if (validation.code === 'INVALID_VERSION') nextErrors.wmsVersion = message
        else if (validation.code === 'UNSUPPORTED_CRS') nextErrors.wmsCrs = message
        else nextErrors.url = message
      }
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    if (kind === 'xyz') {
      onSubmit({ kind, name: name.trim(), url: url.trim() })
    } else {
      onSubmit({
        kind,
        name: name.trim(),
        url: url.trim(),
        wmsLayers: wmsLayers.trim(),
        wmsVersion: normalizeWmsVersion(wmsVersion) ?? '1.1.1',
        wmsFormat: wmsFormat.trim() || 'image/png',
        wmsCrs: 'EPSG:3857',
      })
    }

    setName('')
    setUrl('')
    setWmsLayers('')
  }

  return (
    <section className="layers-section" aria-labelledby="layers-tile-title">
      <h2 id="layers-tile-title" className="layers-section__title">
        {t('layers.addTileTitle')}
      </h2>
      <form className="layers-form" onSubmit={handleSubmit} noValidate>
        <fieldset className="layers-kind-toggle" aria-label={t('layers.tileKindAria')}>
          <button
            type="button"
            className="layers-kind-btn"
            aria-pressed={kind === 'xyz'}
            onClick={() => changeKind('xyz')}
          >
            {t('layers.kindXyz')}
          </button>
          <button
            type="button"
            className="layers-kind-btn"
            aria-pressed={kind === 'wms'}
            onClick={() => changeKind('wms')}
          >
            {t('layers.kindWms')}
          </button>
        </fieldset>

        <div className="layers-field">
          <label className="layers-field__label" htmlFor="layers-tile-name">
            {t('layers.nameLabel')}
          </label>
          <input
            id="layers-tile-name"
            type="text"
            value={name}
            placeholder={t('layers.namePlaceholder')}
            aria-invalid={Boolean(errorMessages.name)}
            aria-describedby={errorMessages.name ? 'layers-tile-name-error' : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          {errorMessages.name ? (
            <span id="layers-tile-name-error" className="layers-error" role="alert">
              {errorMessages.name}
            </span>
          ) : null}
        </div>

        <div className="layers-field">
          <label className="layers-field__label" htmlFor="layers-tile-url">
            {kind === 'xyz' ? t('layers.xyzUrlLabel') : t('layers.wmsUrlLabel')}
          </label>
          <input
            id="layers-tile-url"
            type="url"
            value={url}
            placeholder={
              kind === 'xyz' ? t('layers.xyzUrlPlaceholder') : t('layers.wmsUrlPlaceholder')
            }
            aria-invalid={Boolean(errorMessages.url)}
            aria-describedby={errorMessages.url ? 'layers-tile-url-error' : undefined}
            onChange={(event) => setUrl(event.target.value)}
          />
          {errorMessages.url ? (
            <span id="layers-tile-url-error" className="layers-error" role="alert">
              {errorMessages.url}
            </span>
          ) : null}
        </div>

        {kind === 'wms' ? (
          <>
            <div className="layers-field">
              <label className="layers-field__label" htmlFor="layers-tile-wms-layers">
                {t('layers.wmsLayersLabel')}
              </label>
              <input
                id="layers-tile-wms-layers"
                type="text"
                value={wmsLayers}
                placeholder={t('layers.wmsLayersPlaceholder')}
                aria-invalid={Boolean(errorMessages.wmsLayers)}
                aria-describedby={
                  errorMessages.wmsLayers ? 'layers-tile-wms-layers-error' : undefined
                }
                onChange={(event) => setWmsLayers(event.target.value)}
              />
              {errorMessages.wmsLayers ? (
                <span id="layers-tile-wms-layers-error" className="layers-error" role="alert">
                  {errorMessages.wmsLayers}
                </span>
              ) : null}
            </div>

            <div className="layers-form__row">
              <div className="layers-field">
                <label className="layers-field__label" htmlFor="layers-tile-wms-version">
                  {t('layers.wmsVersionLabel')}
                </label>
                <div className="layers-select">
                  <select
                    id="layers-tile-wms-version"
                    value={wmsVersion}
                    onChange={(event) => setWmsVersion(event.target.value as WmsVersion)}
                  >
                    <option value="1.1.1">1.1.1</option>
                    <option value="1.3.0">1.3.0</option>
                  </select>
                </div>
                {errorMessages.wmsVersion ? (
                  <span className="layers-error" role="alert">
                    {errorMessages.wmsVersion}
                  </span>
                ) : null}
              </div>

              <div className="layers-field">
                <label className="layers-field__label" htmlFor="layers-tile-wms-format">
                  {t('layers.wmsFormatLabel')}
                </label>
                <input
                  id="layers-tile-wms-format"
                  type="text"
                  value={wmsFormat}
                  aria-invalid={Boolean(errorMessages.wmsFormat)}
                  onChange={(event) => setWmsFormat(event.target.value)}
                />
                {errorMessages.wmsFormat ? (
                  <span className="layers-error" role="alert">
                    {errorMessages.wmsFormat}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="layers-field">
              <label className="layers-field__label" htmlFor="layers-tile-wms-crs">
                {t('layers.wmsCrsLabel')}
              </label>
              <input id="layers-tile-wms-crs" type="text" value="EPSG:3857" readOnly />
              {errorMessages.wmsCrs ? (
                <span className="layers-error" role="alert">
                  {errorMessages.wmsCrs}
                </span>
              ) : null}
            </div>
          </>
        ) : null}

        <button type="submit" className="layers-button layers-button--primary">
          {t('layers.addTile')}
        </button>
      </form>
    </section>
  )
}
