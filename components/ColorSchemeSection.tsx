import { memo } from 'react'
import { SettingsToggleRow } from '@/components/SettingsToggleRow'
import type { useColorVisionScheme } from '@/hooks/useColorVisionScheme'
import { useLocale } from '@/hooks/useLocale'
import type { ColorVisionScheme } from '@/lib/color_vision_scheme'

type ColorSchemeSettingsProps = Pick<
  ReturnType<typeof useColorVisionScheme>,
  'scheme' | 'isLoaded' | 'setScheme'
>

export const ColorSchemeSection = memo(
  ({ scheme, isLoaded, setScheme }: ColorSchemeSettingsProps) => {
    const { t } = useLocale()
    const isDisabled = !isLoaded

    const handleToggle = (target: ColorVisionScheme, checked: boolean) => {
      if (checked) {
        setScheme(target)
      } else if (scheme === target) {
        setScheme(null)
      }
    }

    return (
      <section
        className="settings-toggle-item settings-color-scheme"
        aria-labelledby="settings-color-scheme-heading"
      >
        <h4 id="settings-color-scheme-heading" className="settings-section-title">
          {t('settings.colorScheme')}
        </h4>
        <div className="settings-color-scheme-preview" aria-hidden="true">
          <span className="settings-color-scheme-swatch settings-color-scheme-swatch--accent" />
          <span className="settings-color-scheme-swatch settings-color-scheme-swatch--success" />
          <span className="settings-color-scheme-swatch settings-color-scheme-swatch--warning" />
          <span className="settings-color-scheme-swatch settings-color-scheme-swatch--error" />
          <span className="settings-color-scheme-swatch settings-color-scheme-swatch--link" />
        </div>
        <div className="settings-color-scheme-options">
          <SettingsToggleRow
            id="settings-color-scheme-protanopia"
            variant="plain"
            title={t('settings.colorSchemeProtanopia')}
            ariaLabel={t('settings.colorSchemeProtanopiaAria')}
            checked={scheme === 'protanopia'}
            disabled={isDisabled}
            onChange={(checked) => handleToggle('protanopia', checked)}
          />
          <SettingsToggleRow
            id="settings-color-scheme-deuteranopia"
            variant="plain"
            title={t('settings.colorSchemeDeuteranopia')}
            ariaLabel={t('settings.colorSchemeDeuteranopiaAria')}
            checked={scheme === 'deuteranopia'}
            disabled={isDisabled}
            onChange={(checked) => handleToggle('deuteranopia', checked)}
          />
          <SettingsToggleRow
            id="settings-color-scheme-tritanopia"
            variant="plain"
            title={t('settings.colorSchemeTritanopia')}
            ariaLabel={t('settings.colorSchemeTritanopiaAria')}
            checked={scheme === 'tritanopia'}
            disabled={isDisabled}
            onChange={(checked) => handleToggle('tritanopia', checked)}
          />
        </div>
      </section>
    )
  },
)
