import {
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useLocale } from '@/hooks/useLocale'
import { GROUP_FILTER_ALL, type NotesFilter } from '@/lib/notes/panel/filters'
import { NOTES_TRANSFER_ACCEPT } from '@/lib/notes/transfer'
import { CreateActions } from './CreateActions'
import { FilterBar } from './FilterBar'
import { SelectionBar } from './SelectionBar'

const MENU_GAP = 6
const VIEWPORT_MARGIN = 8

/** Количество активных сужающих фильтров — для бейджа на узкой панели. */
const countActiveFilters = (filter: Partial<NotesFilter>): number => {
  let count = filter.kinds?.length ?? 0
  if (filter.group && filter.group !== GROUP_FILTER_ALL) count += 1
  if (filter.visibility && filter.visibility !== 'all') count += 1
  return count
}

type MenuPos = { left: number; top?: number; bottom?: number }

const FilterIcon = () => (
  <svg
    className="notes-panel__filter-icon"
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2 3h12l-4.5 5.2v4.3l-3 1.5V8.2L2 3z" />
  </svg>
)

/**
 * Строка инструментов списка: создание, редкие действия (импорт/экспорт),
 * фильтры либо действия с отмеченным.
 *
 * Выбор — режим, а не ещё одна полоса: пока что-то отмечено, панель выбора
 * встаёт на место создания и фильтров.
 */
export const ListToolbar = ({
  create,
  filters,
  selection,
  transfer,
  hasNotes,
}: {
  create: ComponentProps<typeof CreateActions>
  filters: ComponentProps<typeof FilterBar>
  selection: ComponentProps<typeof SelectionBar>
  transfer?: {
    onImport: (file: File) => void
    onExport: () => void
  }
  /** Есть ли что отмечать: при пустом списке кнопка не нужна. */
  hasNotes: boolean
}) => {
  const { t } = useLocale()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const moreButtonRef = useRef<HTMLButtonElement | null>(null)
  const moreMenuRef = useRef<HTMLDivElement | null>(null)
  const moreItemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const [moreOpen, setMoreOpen] = useState(false)
  const [morePos, setMorePos] = useState<MenuPos | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const activeFiltersCount = countActiveFilters(filters.filter)

  const measureMore = useCallback((): MenuPos | null => {
    const anchor = moreButtonRef.current
    if (!anchor) return null
    const rect = anchor.getBoundingClientRect()
    const menuWidth = moreMenuRef.current?.offsetWidth ?? 160
    const menuHeight = moreMenuRef.current?.offsetHeight ?? 100
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, window.innerWidth - menuWidth - VIEWPORT_MARGIN),
    )
    const spaceBelow = window.innerHeight - rect.bottom - MENU_GAP
    const spaceAbove = rect.top - MENU_GAP
    return spaceBelow >= menuHeight || spaceBelow >= spaceAbove
      ? { left, top: rect.bottom + MENU_GAP }
      : { left, bottom: window.innerHeight - rect.top + MENU_GAP }
  }, [])

  useLayoutEffect(() => {
    if (!moreOpen) return
    setMorePos(measureMore())
  }, [measureMore, moreOpen])

  useEffect(() => {
    if (!moreOpen) return
    const update = () => setMorePos(measureMore())
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (moreMenuRef.current?.contains(target)) return
      if (moreButtonRef.current?.contains(target)) return
      setMoreOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setMoreOpen(false)
      moreButtonRef.current?.focus()
    }
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [measureMore, moreOpen])

  useEffect(() => {
    if (moreOpen) moreItemRefs.current[0]?.focus()
  }, [moreOpen])

  const onMoreMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = moreItemRefs.current.filter(
      (item): item is HTMLButtonElement => item !== null && !item.disabled,
    )
    if (items.length === 0) return
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      items[(currentIndex + 1) % items.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      items[(currentIndex - 1 + items.length) % items.length]?.focus()
    } else if (event.key === 'Tab') {
      setMoreOpen(false)
    }
  }

  if (selection.count > 0) return <SelectionBar {...selection} />

  return (
    <div className="notes-panel__toolbar-wrap">
      <div className="notes-panel__toolbar">
        <CreateActions {...create} />
        {transfer && (
          <div className="notes-panel__transfer-actions">
            <input
              ref={fileInputRef}
              className="notes-panel__visually-hidden"
              type="file"
              accept={NOTES_TRANSFER_ACCEPT}
              aria-label={t('notesPanel.importButton')}
              tabIndex={-1}
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) transfer.onImport(file)
                event.target.value = ''
              }}
            />
            <button
              ref={moreButtonRef}
              type="button"
              className="notes-panel__button notes-panel__more-button"
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              aria-label={t('notesPanel.moreActions')}
              title={t('notesPanel.moreActions')}
              onClick={() => setMoreOpen((open) => !open)}
            >
              {t('notesPanel.moreActions')}
              <span className="notes-panel__button-tick" aria-hidden="true" />
            </button>
            {moreOpen &&
              morePos &&
              createPortal(
                <div
                  ref={moreMenuRef}
                  className="notes-panel__shape-picker notes-panel__shape-picker--portal notes-panel__more-menu"
                  role="menu"
                  style={{
                    position: 'fixed',
                    left: morePos.left,
                    ...(morePos.top !== undefined
                      ? { top: morePos.top }
                      : { bottom: morePos.bottom }),
                  }}
                  onKeyDown={onMoreMenuKeyDown}
                >
                  <button
                    ref={(el) => {
                      moreItemRefs.current[0] = el
                    }}
                    type="button"
                    role="menuitem"
                    className="notes-panel__shape-item"
                    onClick={() => {
                      setMoreOpen(false)
                      fileInputRef.current?.click()
                    }}
                  >
                    {t('notesPanel.importButton')}
                  </button>
                  <button
                    ref={(el) => {
                      moreItemRefs.current[1] = el
                    }}
                    type="button"
                    role="menuitem"
                    className="notes-panel__shape-item"
                    disabled={!hasNotes}
                    onClick={() => {
                      setMoreOpen(false)
                      transfer.onExport()
                    }}
                  >
                    {t('notesPanel.exportButton')}
                  </button>
                </div>,
                document.body,
              )}
          </div>
        )}

        <span className="notes-panel__toolbar-divider" aria-hidden="true" />

        <button
          type="button"
          className="notes-panel__button notes-panel__filters-toggle"
          aria-expanded={filtersOpen}
          data-active={activeFiltersCount > 0}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <FilterIcon />
          <span>{t('notesPanel.filtersToggle')}</span>
          {activeFiltersCount > 0 && (
            <span className="notes-panel__filters-badge">{activeFiltersCount}</span>
          )}
          <span className="notes-panel__button-tick" aria-hidden="true" />
        </button>

        {!filtersOpen && activeFiltersCount > 0 && (
          <button type="button" className="notes-panel__link-button" onClick={filters.onReset}>
            {t('notesPanel.filterReset')}
          </button>
        )}

        {hasNotes && (
          <button
            type="button"
            className="notes-panel__link-button notes-panel__toolbar-select-all"
            onClick={selection.onSelectAll}
          >
            {t('notesPanel.selectAll')}
          </button>
        )}
      </div>

      {filtersOpen && (
        <div className="notes-panel__filters-drawer">
          <FilterBar {...filters} />
        </div>
      )}
    </div>
  )
}
