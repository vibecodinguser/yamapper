import {
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'

const TOOLTIP_GAP = 5
const VIEWPORT_MARGIN = 4

/**
 * Тултип как у нативных кнопок редактора (`.nk-popup_view_tooltip`): тёмная
 * плашка под элементом с разворотом наверх у нижнего края окна. В iframe панели
 * стилей редактора нет, поэтому рисуем портал на `body` и позиционируем
 * фиксированно, чтобы подсказку не резала прокрутка настроек.
 */
export const useNativeTooltip = (text: string) => {
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const tooltipId = useId()

  const show = useCallback((event: ReactMouseEvent<HTMLElement> | ReactFocusEvent<HTMLElement>) => {
    setAnchorRect(event.currentTarget.getBoundingClientRect())
  }, [])
  const hide = useCallback(() => setAnchorRect(null), [])

  useLayoutEffect(() => {
    const tooltip = tooltipRef.current
    if (!anchorRect || !tooltip) return
    const { width, height } = tooltip.getBoundingClientRect()
    const centered = anchorRect.left + anchorRect.width / 2 - width / 2
    const left = Math.min(
      Math.max(centered, VIEWPORT_MARGIN),
      Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN),
    )
    const below = anchorRect.bottom + TOOLTIP_GAP
    const top =
      below + height + VIEWPORT_MARGIN <= window.innerHeight
        ? below
        : Math.max(VIEWPORT_MARGIN, anchorRect.top - TOOLTIP_GAP - height)
    tooltip.style.left = `${left}px`
    tooltip.style.top = `${top}px`
  }, [anchorRect])

  return {
    hide,
    triggerProps: {
      onMouseEnter: show,
      onMouseLeave: hide,
      onFocus: show,
      onBlur: hide,
      'aria-describedby': anchorRect ? tooltipId : undefined,
    },
    tooltip: anchorRect
      ? createPortal(
          <div ref={tooltipRef} id={tooltipId} className="settings-native-tooltip" role="tooltip">
            {text}
          </div>,
          document.body,
        )
      : null,
  }
}
