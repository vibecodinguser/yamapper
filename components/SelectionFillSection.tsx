import { type ChangeEvent, memo } from 'react'
import { SettingsToggleRow } from '@/components/SettingsToggleRow'
import { useTranslate } from '@/hooks/useLocale'
import type { useSelectionFill } from '@/hooks/useSelectionFill'
import { DEFAULT_SELECTION_FILL_COLOR, toSelectionFillColorInputValue } from '@/lib/selection_fill'

export type SelectionFillSettingsProps = Pick<
  ReturnType<typeof useSelectionFill>,
  | 'settings'
  | 'isLoaded'
  | 'draftInput'
  | 'validationError'
  | 'setEnabled'
  | 'handleColorInputChange'
  | 'handleColorPickerChange'
>

export const SelectionFillSection = memo(
  ({
    settings,
    isLoaded,
    draftInput,
    validationError,
    setEnabled,
    handleColorInputChange,
    handleColorPickerChange,
  }: SelectionFillSettingsProps) => {
    const t = useTranslate()
    const isColorDisabled = !isLoaded || !settings.enabled
    const inputId = 'selection-fill-color'
    const errorId = `${inputId}-error`
    const hasError = Boolean(validationError)
    const inputGroupClassName = hasError
      ? 'settings-color-input-group settings-color-input-group--invalid'
      : 'settings-color-input-group'

    const handleTextChange = (event: ChangeEvent<HTMLInputElement>): void => {
      handleColorInputChange(event.target.value)
    }

    const handlePickerChange = (event: ChangeEvent<HTMLInputElement>): void => {
      handleColorPickerChange(event.target.value)
    }

    return (
      <SettingsToggleRow
        id="settings-selection-fill-enabled"
        variant="plain"
        title={t('settings.selectionFill')}
        ariaLabel={t('settings.selectionFillAria')}
        checked={settings.enabled}
        disabled={!isLoaded}
        onChange={setEnabled}
      >
        <div className="settings-selection-fill-colors">
          <div className="settings-selection-fill-row">
            <label htmlFor={inputId} className="settings-selection-fill-label">
              {t('settings.selectionFillColor')}
            </label>
            <div className="settings-selection-fill-field">
              <input
                type="color"
                className="settings-color-picker"
                value={settings.color}
                disabled={isColorDisabled}
                aria-label={t('settings.selectionFillPickColorAria')}
                onChange={handlePickerChange}
              />
              <div className={inputGroupClassName}>
                <span className="settings-color-prefix" aria-hidden>
                  #
                </span>
                <input
                  id={inputId}
                  type="text"
                  className="settings-color-input"
                  value={draftInput}
                  placeholder={toSelectionFillColorInputValue(DEFAULT_SELECTION_FILL_COLOR)}
                  disabled={isColorDisabled}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={hasError ? true : undefined}
                  aria-describedby={hasError ? errorId : undefined}
                  onChange={handleTextChange}
                />
              </div>
            </div>
            {validationError && (
              <p id={errorId} className="settings-field-error" role="alert">
                {validationError}
              </p>
            )}
          </div>
        </div>
      </SettingsToggleRow>
    )
  },
)
