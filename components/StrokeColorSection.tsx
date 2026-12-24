import { type ChangeEvent, memo } from 'react'
import { SettingsToggleRow } from '@/components/SettingsToggleRow'
import { useTranslate } from '@/hooks/useLocale'
import type { useStrokeColor } from '@/hooks/useStrokeColor'
import { DEFAULT_STROKE_COLOR_INPUT, toStrokeColorInputValue } from '@/lib/stroke_color'

export type StrokeColorSettingsProps = Pick<
  ReturnType<typeof useStrokeColor>,
  | 'inputValue'
  | 'effectiveColor'
  | 'validationError'
  | 'applyStatus'
  | 'isLoaded'
  | 'isEnabled'
  | 'setEnabled'
  | 'handleInputChange'
> & {
  /** `card` — самостоятельная карточка настроек, `plain` — строка внутри общей секции. */
  variant?: 'card' | 'plain'
}

export const StrokeColorSection = memo(
  ({
    inputValue,
    effectiveColor,
    validationError,
    applyStatus,
    isLoaded,
    isEnabled,
    setEnabled,
    handleInputChange,
    variant = 'card',
  }: StrokeColorSettingsProps) => {
    const t = useTranslate()

    const isStrokeColorDisabled = !isLoaded || !isEnabled
    const hasValidationError = Boolean(validationError)
    const colorInputGroupClassName = hasValidationError
      ? 'settings-color-input-group settings-color-input-group--invalid'
      : 'settings-color-input-group'

    const onColorPickerChange = (value: string) => {
      const normalizedValue = toStrokeColorInputValue(value)
      handleInputChange(normalizedValue)
    }

    const onColorPickerInputChange = (event: ChangeEvent<HTMLInputElement>) => {
      onColorPickerChange(event.target.value)
    }

    const onStrokeColorInputChange = (event: ChangeEvent<HTMLInputElement>) => {
      onColorPickerChange(event.target.value)
    }

    return (
      <SettingsToggleRow
        id="settings-stroke-color-enabled"
        variant={variant}
        title={t('settings.strokeColor')}
        ariaLabel={t('settings.strokeColorAria')}
        checked={isEnabled}
        disabled={!isLoaded}
        onChange={setEnabled}
      >
        <div className="settings-field">
          <div className="settings-color-field">
            <input
              type="color"
              className="settings-color-picker"
              value={effectiveColor}
              disabled={isStrokeColorDisabled}
              aria-label={t('settings.pickStrokeColorAria')}
              onChange={onColorPickerInputChange}
            />
            <div className={colorInputGroupClassName}>
              <span className="settings-color-prefix" aria-hidden>
                #
              </span>
              <input
                id="stroke-color-input"
                type="text"
                className="settings-color-input"
                value={inputValue}
                placeholder={DEFAULT_STROKE_COLOR_INPUT}
                disabled={isStrokeColorDisabled}
                aria-label={t('settings.strokeColor')}
                aria-invalid={hasValidationError ? true : undefined}
                aria-describedby="stroke-color-hint stroke-color-error"
                onChange={onStrokeColorInputChange}
              />
            </div>
          </div>

          {validationError && (
            <p id="stroke-color-error" className="settings-field-error" role="alert">
              {validationError}
            </p>
          )}
          {applyStatus === 'success' && (
            <p className="settings-field-success" role="status">
              {t('settings.strokeColorApplied')}
            </p>
          )}
          {applyStatus === 'error' && (
            <p className="settings-field-error" role="alert">
              {t('settings.strokeColorApplyError')}
            </p>
          )}
        </div>
      </SettingsToggleRow>
    )
  },
)
