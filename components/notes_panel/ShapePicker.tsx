import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useLocale } from '@/hooks/useLocale'
import type { DrawableNoteKind } from '@/lib/notes/protocol'
import { NoteKindIcon } from './NoteKindIcon'

type ShapeOption = {
  kind: DrawableNoteKind
  labelKey:
    | 'notesPanel.kindPoint'
    | 'notesPanel.kindLine'
    | 'notesPanel.kindPolygon'
    | 'notesPanel.kindSquare'
    | 'notesPanel.kindCircle'
  /** Как фигура рисуется: кликами по вершинам или протяжкой. */
  hintKey: 'notesPanel.drawHintClicks' | 'notesPanel.drawHintDrag'
}

const SHAPES: ShapeOption[] = [
  { kind: 'Point', labelKey: 'notesPanel.kindPoint', hintKey: 'notesPanel.drawHintClicks' },
  { kind: 'Line', labelKey: 'notesPanel.kindLine', hintKey: 'notesPanel.drawHintClicks' },
  { kind: 'Polygon', labelKey: 'notesPanel.kindPolygon', hintKey: 'notesPanel.drawHintClicks' },
  { kind: 'Square', labelKey: 'notesPanel.kindSquare', hintKey: 'notesPanel.drawHintDrag' },
  { kind: 'Circle', labelKey: 'notesPanel.kindCircle', hintKey: 'notesPanel.drawHintDrag' },
]

const POPUP_GAP = 6
const VIEWPORT_MARGIN = 8

type MenuPlacement = {
  left: number
  side: 'top' | 'bottom'
  top?: number
  bottom?: number
}

/**
 * Меню «Создать»: выбор вида фигуры.
 *
 * Когда передан `anchorRef`, рендерится в портале на `document.body` с
 * `position: fixed`: родитель `.notes-panel__body` имеет `overflow: hidden`,
 * поэтому на компактной панели обычное `position: absolute` обрезалось.
 */
export const ShapePicker = ({
  onPick,
  onCancel,
  busy,
  anchorRef,
}: {
  onPick: (kind: DrawableNoteKind) => void
  onCancel: () => void
  busy: boolean
  anchorRef?: RefObject<HTMLButtonElement | null>
}) => {
  const { t } = useLocale()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel

  const usePortal = Boolean(anchorRef?.current)
  const [placement, setPlacement] = useState<MenuPlacement | null>(null)

  const measure = useCallback((): MenuPlacement | null => {
    const anchor = anchorRef?.current
    if (!anchor) return null
    const rect = anchor.getBoundingClientRect()
    const menu = rootRef.current
    const width = menu?.offsetWidth ?? 220
    const height = menu?.offsetHeight ?? 232
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, window.innerWidth - width - VIEWPORT_MARGIN),
    )
    const spaceBelow = window.innerHeight - rect.bottom - POPUP_GAP
    const spaceAbove = rect.top - POPUP_GAP
    const side = spaceBelow >= height || spaceBelow >= spaceAbove ? 'bottom' : 'top'
    return side === 'bottom'
      ? { left, side, top: rect.bottom + POPUP_GAP }
      : { left, side, bottom: window.innerHeight - rect.top + POPUP_GAP }
  }, [anchorRef])

  useLayoutEffect(() => {
    if (!usePortal) return
    setPlacement(measure())
  }, [measure, usePortal])

  useEffect(() => {
    if (!usePortal) return
    const update = () => setPlacement(measure())
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [measure, usePortal])

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (rootRef.current?.contains(target)) return
      if (anchorRef?.current?.contains(target)) return
      cancelRef.current()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      cancelRef.current()
      anchorRef?.current?.focus()
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [anchorRef])

  useEffect(() => {
    itemRefs.current[0]?.focus()
  }, [])

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const active =
      document.activeElement instanceof HTMLButtonElement ? document.activeElement : null
    const currentIndex = active ? itemRefs.current.indexOf(active) : -1
    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault()
        const next = currentIndex < 0 ? 0 : (currentIndex + 1) % SHAPES.length
        itemRefs.current[next]?.focus()
        break
      }
      case 'ArrowUp': {
        event.preventDefault()
        const prev = currentIndex <= 0 ? SHAPES.length - 1 : currentIndex - 1
        itemRefs.current[prev]?.focus()
        break
      }
      case 'Home':
        event.preventDefault()
        itemRefs.current[0]?.focus()
        break
      case 'End':
        event.preventDefault()
        itemRefs.current[SHAPES.length - 1]?.focus()
        break
      case 'Tab':
        cancelRef.current()
        break
      default:
        break
    }
  }

  const style =
    usePortal && placement
      ? {
          position: 'fixed' as const,
          left: placement.left,
          ...(placement.side === 'bottom' ? { top: placement.top } : { bottom: placement.bottom }),
        }
      : undefined

  const menu = (
    <div
      className={`notes-panel__shape-picker${usePortal ? ' notes-panel__shape-picker--portal' : ''}`}
      ref={rootRef}
      role="menu"
      style={style}
      onKeyDown={onMenuKeyDown}
    >
      {SHAPES.map(({ kind, labelKey, hintKey }, index) => (
        <button
          key={kind}
          ref={(element) => {
            itemRefs.current[index] = element
          }}
          type="button"
          role="menuitem"
          className="notes-panel__shape-item"
          data-kind={kind}
          title={t(hintKey)}
          disabled={busy}
          onClick={() => onPick(kind)}
        >
          <span className="notes-panel__shape-item-icon" aria-hidden="true">
            <NoteKindIcon kind={kind} />
          </span>
          {t(labelKey)}
        </button>
      ))}
    </div>
  )

  return usePortal ? createPortal(menu, document.body) : menu
}
