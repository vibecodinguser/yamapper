import { type ReactNode, useEffect, useState } from 'react'
import { useLocale } from '@/hooks/useLocale'
import { NOTE_PALETTE } from '@/lib/notes/model/palette'
import { colorLabel } from '@/lib/notes/panel/labels'

/**
 * Выбор цвета заметки: фиксированная палитра плюс свой цвет.
 *
 * `children` рисуются под палитрой в той же рамке — сюда встают настройки,
 * которые берут этот же цвет (заливка).
 */
export const ColorPicker = ({
  value,
  onChange,
  label,
  children,
}: {
  value: string | null
  onChange: (color: string) => void
  label: string
  children?: ReactNode
}) => {
  const { t, locale } = useLocale()
  const [custom, setCustom] = useState(value ?? NOTE_PALETTE[0])

  useEffect(() => {
    if (value) setCustom(value)
  }, [value])

  const normalizedValue = value?.toLowerCase() ?? null
  const isCustomActive =
    normalizedValue !== null &&
    !NOTE_PALETTE.some((paletteColor) => paletteColor.toLowerCase() === normalizedValue)

  return (
    <fieldset className="notes-panel__field-group notes-panel__field-group--color">
      <legend className="notes-panel__field-group-title">{label}</legend>
      <div className="notes-panel__colors">
        {NOTE_PALETTE.map((color) => {
          const active = normalizedValue === color.toLowerCase()
          const name = colorLabel(color, locale)
          return (
            <button
              key={color}
              type="button"
              className="notes-panel__color"
              data-active={active}
              style={{ backgroundColor: color }}
              title={name}
              aria-label={name}
              aria-pressed={active}
              onClick={() => onChange(color)}
            />
          )
        })}
        <label
          className="notes-panel__color notes-panel__color--custom"
          data-active={isCustomActive}
          style={isCustomActive && value ? { background: value } : undefined}
          title={
            isCustomActive && value
              ? `${t('notesPanel.customColor')}: ${value}`
              : t('notesPanel.customColor')
          }
        >
          <input
            type="color"
            value={custom}
            aria-label={t('notesPanel.customColor')}
            onChange={(event) => {
              setCustom(event.target.value)
              onChange(event.target.value)
            }}
          />
        </label>
      </div>
      {children}
    </fieldset>
  )
}
