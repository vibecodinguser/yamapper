import { useEffect, useState } from 'react'
import { useTranslate } from '@/hooks/useLocale'
import { AUTO_CRS, CRS_PRESETS, type CrsReport, type CrsSelection, findCrsPreset } from '@/lib/crs'
import { formatPreviewBounds, type UploadPreviewBounds } from '@/lib/upload_preview'

const CUSTOM_VALUE = '__custom__'
const DETECTED_VALUE = '__detected__'

const statusText = (
  report: CrsReport | undefined,
  t: ReturnType<typeof useTranslate>,
): string | null => {
  if (!report) return null
  switch (report.status) {
    case 'detected':
      return t('upload.crsDetected', { crs: report.label })
    case 'manual':
      return t('upload.crsManual', { crs: report.label })
    case 'assumed':
      return t('upload.crsAssumed')
    default:
      return t('upload.crsWgs84')
  }
}

/** Выбор системы координат исходного файла и предупреждение о её отсутствии. */
export const UploadFileCrs = ({
  selection,
  disabled,
  report,
  bounds,
  onChange,
}: {
  selection: CrsSelection
  disabled: boolean
  report?: CrsReport
  bounds?: UploadPreviewBounds | null
  onChange: (selection: CrsSelection) => void
}) => {
  const t = useTranslate()
  const preset = selection.kind === 'manual' ? findCrsPreset(selection.value) : undefined
  const [customMode, setCustomMode] = useState(Boolean(selection.kind === 'manual' && !preset))
  const [customValue, setCustomValue] = useState(
    selection.kind === 'manual' && !preset ? selection.value : '',
  )
  const [showAutoValue, setShowAutoValue] = useState(false)

  useEffect(
    function syncSelection() {
      if (selection.kind === 'auto') {
        setCustomMode(false)
        return
      }
      setShowAutoValue(false)
      const matchedPreset = findCrsPreset(selection.value)
      if (matchedPreset) {
        setCustomMode(false)
      } else {
        setCustomMode(true)
        setCustomValue(selection.value)
      }
    },
    [selection],
  )

  const detectedDefinition = report
    ? (report.definition ??
      (report.status === 'wgs84' || report.status === 'assumed' ? 'EPSG:4326' : undefined))
    : undefined
  const detectedPreset =
    selection.kind === 'auto' && detectedDefinition ? findCrsPreset(detectedDefinition) : undefined
  const showDetectedOption =
    selection.kind === 'auto' && !showAutoValue && report !== undefined && !detectedPreset

  let selectValue: string
  if (customMode) {
    selectValue = CUSTOM_VALUE
  } else if (selection.kind === 'manual') {
    selectValue = preset?.id ?? CUSTOM_VALUE
  } else if (showAutoValue || !report) {
    selectValue = 'auto'
  } else if (detectedPreset) {
    selectValue = detectedPreset.id
  } else {
    selectValue = DETECTED_VALUE
  }

  const commitCustom = (): void => {
    const value = customValue.trim()
    if (!value) return
    onChange({ kind: 'manual', value })
  }

  const status = statusText(report, t)
  const warningText =
    report?.warning === 'MISSING_PRJ'
      ? t('upload.crsWarningMissingPrj')
      : report?.warning === 'UNRECOGNIZED_PRJ'
        ? t('upload.crsWarningUnrecognizedPrj')
        : null

  return (
    <div className="upload-crs">
      <div className="upload-crs-row">
        <label className="upload-crs-field">
          <span className="upload-crs-label">{t('upload.crsLabel')}</span>
          <select
            className="upload-crs-select"
            aria-label={t('upload.crsLabel')}
            value={selectValue}
            disabled={disabled}
            onChange={(event) => {
              const value = event.target.value
              if (value === CUSTOM_VALUE) {
                setCustomMode(true)
                setShowAutoValue(false)
                if (selection.kind === 'manual') setCustomValue(selection.value)
                return
              }
              if (value === DETECTED_VALUE) return
              if (value === 'auto') {
                setCustomMode(false)
                setShowAutoValue(true)
                onChange(AUTO_CRS)
                return
              }
              const chosen = CRS_PRESETS.find((item) => item.id === value)
              if (chosen) {
                setCustomMode(false)
                setShowAutoValue(false)
                onChange({ kind: 'manual', value: chosen.definition })
              }
            }}
          >
            <option value="auto">{t('upload.crsAuto')}</option>
            {showDetectedOption && report ? (
              <option value={DETECTED_VALUE}>{report.label}</option>
            ) : null}
            {CRS_PRESETS.map((item) => (
              <option key={item.id} value={item.id}>
                {t(item.labelKey)}
              </option>
            ))}
            <option value={CUSTOM_VALUE}>{t('upload.crsCustom')}</option>
          </select>
        </label>
        {customMode && (
          <div className="upload-crs-custom">
            <input
              className="upload-crs-input"
              type="text"
              value={customValue}
              disabled={disabled}
              aria-label={t('upload.crsCustom')}
              placeholder={t('upload.crsCustomPlaceholder')}
              onChange={(event) => setCustomValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commitCustom()
                }
              }}
            />
            <button
              type="button"
              className="upload-crs-apply"
              disabled={disabled || customValue.trim() === ''}
              onClick={commitCustom}
            >
              {t('upload.crsApply')}
            </button>
          </div>
        )}
      </div>
      {status ? (
        <p className="upload-crs-status">
          {status}
          {bounds ? ` · ${t('upload.crsBbox', { bounds: formatPreviewBounds(bounds) })}` : ''}
        </p>
      ) : null}
      {warningText ? (
        <p className="upload-crs-warning" role="status">
          {warningText}
        </p>
      ) : null}
    </div>
  )
}
