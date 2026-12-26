import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useNativeTooltip } from '@/hooks/useNativeTooltip'

/** Зазор между контролом и списком — как у нативного `nk-popup`. */
const POPUP_GAP = 4

/** Дословный контур нативного `nk-icon_id_clock`. */
const CLOCK_ICON_PATH =
  'M18 11c0 3.86-3.14 7-7 7-3.87 0-7-3.14-7-7 0-3.87 3.13-7 7-7 3.86 0 7 3.13 7 7m-8-3v4c0 .3.3.7.3.7.15.2.423.3.7.3h3c.5 0 1-.45 1-1s-.45-1-1-1h-2V8c0-.55-.45-1-1-1s-1 .451-1 1'

/** Стрелка нативного `nk-select__tick` (маска 11×6 в CSS редактора). */
const SELECT_TICK_PATH = 'M10.3 0 5.5 4.7.7 0 0 .7 5.5 6 11 .7z'

const PART_CLASS = 'nk-button nk-button_theme_islands nk-button_size_m settings-tracker-poll-part'

type TrackerPollIntervalSelectProps = Readonly<{
  id: string
  label: string
  value: number
  options: readonly number[]
  disabled: boolean
  formatOption: (minutes: number) => string
  onChange: (minutes: number) => void
}>

type Position = { left: number; top: number; minWidth: number }

/**
 * Интервал опроса — `nk-select` из двух кнопок (часы и стрелка), как селектор
 * типов в фильтре ленты, со списком `nk-popup` + `nk-menu_size_m`.
 *
 * Системный `<select>` не годится: на macOS он открывает список поверх
 * контрола, и вид списка не стилизуется. Здесь список всегда раскрывается
 * вниз, как в редакторе. Он рисуется в портале на `body` с `position: fixed`,
 * иначе его обрезала бы прокрутка панели настроек; при прокрутке и изменении
 * размера окна список закрывается — как нативный попап, который не едет за
 * контролом.
 *
 * Поведение — combobox + listbox: фокус остаётся на кнопке, стрелки двигают
 * подсветку через `aria-activedescendant`, Enter и пробел выбирают, Escape и
 * Tab закрывают без выбора.
 */
export const TrackerPollIntervalSelect = ({
  id,
  label,
  value,
  options,
  disabled,
  formatOption,
  onChange,
}: TrackerPollIntervalSelectProps) => {
  const [position, setPosition] = useState<Position | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const {
    triggerProps,
    tooltip,
    hide: hideTooltip,
  } = useNativeTooltip(`${label}: ${formatOption(value)}`)

  const baseId = useId()
  const popupId = `${baseId}-popup`
  const optionId = (index: number): string => `${baseId}-option-${index}`

  const open = position !== null
  const selectedIndex = Math.max(options.indexOf(value), 0)

  const openMenu = (): void => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    hideTooltip()
    setActiveIndex(selectedIndex)
    setPosition({ left: rect.left, top: rect.bottom + POPUP_GAP, minWidth: rect.width })
  }

  const closeMenu = useCallback((returnFocus: boolean) => {
    setPosition(null)
    if (returnFocus) buttonRef.current?.focus()
  }, [])

  const commit = (index: number): void => {
    const minutes = options[index]
    if (minutes === undefined) return
    onChange(minutes)
    closeMenu(true)
  }

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: MouseEvent): void => {
      const target = event.target as Node | null
      if (!target) return
      if (buttonRef.current?.contains(target) || popupRef.current?.contains(target)) return
      closeMenu(false)
    }
    const onViewportChange = (): void => closeMenu(false)

    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('scroll', onViewportChange, true)
    window.addEventListener('resize', onViewportChange)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('scroll', onViewportChange, true)
      window.removeEventListener('resize', onViewportChange)
    }
  }, [closeMenu, open])

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    const last = options.length - 1
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        if (open) setActiveIndex((index) => Math.min(index + 1, last))
        else openMenu()
        break
      case 'ArrowUp':
        event.preventDefault()
        if (open) setActiveIndex((index) => Math.max(index - 1, 0))
        else openMenu()
        break
      case 'Home':
        if (!open) return
        event.preventDefault()
        setActiveIndex(0)
        break
      case 'End':
        if (!open) return
        event.preventDefault()
        setActiveIndex(last)
        break
      case 'Enter':
      case ' ':
        event.preventDefault()
        if (open) commit(activeIndex)
        else openMenu()
        break
      case 'Escape':
        if (!open) return
        event.preventDefault()
        closeMenu(true)
        break
      case 'Tab':
        if (open) closeMenu(false)
        break
      default:
    }
  }

  return (
    <span
      className={`nk-select nk-select_theme_islands nk-select_size_m nk-feedback-filters-task-types-selector nk-feedback-filters-view__task-types-selector settings-tracker-poll-select${open ? ' nk-select_opened' : ''}`}
      data-open={open}
    >
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className="nk-control-group settings-tracker-poll-group"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? popupId : undefined}
        aria-activedescendant={open ? optionId(activeIndex) : undefined}
        aria-label={label}
        disabled={disabled}
        onClick={() => {
          if (open) closeMenu(true)
          else openMenu()
        }}
        onKeyDown={onKeyDown}
        {...triggerProps}
      >
        <span className={PART_CLASS}>
          <svg
            className="nk-icon nk-icon_align_auto nk-icon_id_clock settings-tracker-icon"
            viewBox="0 0 22 22"
            aria-hidden="true"
            focusable="false"
          >
            <path d={CLOCK_ICON_PATH} fillRule="evenodd" clipRule="evenodd" />
          </svg>
        </span>
        <span className={PART_CLASS}>
          <span className="nk-select__tick settings-tracker-poll-tick">
            <svg viewBox="0 0 11 6" aria-hidden="true" focusable="false">
              <path d={SELECT_TICK_PATH} />
            </svg>
          </span>
        </span>
      </button>
      {tooltip}

      {position &&
        createPortal(
          <div
            ref={popupRef}
            className="nk-popup nk-popup_theme_islands nk-popup_direction_bottom-left nk-popup_visible settings-tracker-poll-popup"
            style={position}
          >
            <div
              id={popupId}
              className="nk-menu nk-menu_theme_islands nk-menu_size_m nk-menu_mode_radio settings-tracker-poll-menu"
              role="listbox"
              aria-label={label}
            >
              {options.map((minutes, index) => {
                const selected = minutes === value
                return (
                  // biome-ignore lint/a11y/useKeyWithClickEvents: фокус не покидает кнопку, клавиатуру обрабатывает она
                  <div
                    key={minutes}
                    id={optionId(index)}
                    className="nk-menu-item nk-menu-item_theme_islands settings-tracker-poll-option"
                    data-active={index === activeIndex}
                    role="option"
                    aria-selected={selected}
                    tabIndex={-1}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => commit(index)}
                  >
                    {formatOption(minutes)}
                  </div>
                )
              })}
            </div>
          </div>,
          document.body,
        )}
    </span>
  )
}
