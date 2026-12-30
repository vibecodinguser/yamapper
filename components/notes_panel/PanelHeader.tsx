import { useLocale } from '@/hooks/useLocale'
import { NOTES_PANEL_CLOSE_MESSAGE, NOTES_PANEL_LAYOUT_MESSAGE } from '@/lib/notes_panel/host'

export type PanelLayout = 'compact' | 'full'

const requestLayout = (layout: PanelLayout): void => {
  window.parent?.postMessage({ action: NOTES_PANEL_LAYOUT_MESSAGE, layout }, '*')
}

const requestClose = (): void => {
  window.parent?.postMessage({ action: NOTES_PANEL_CLOSE_MESSAGE }, '*')
}

const ExpandIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M12 4h4v4" />
    <path d="M16 4l-5 5" />
    <path d="M8 16H4v-4" />
    <path d="M4 16l5-5" />
  </svg>
)

const CollapseIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M15 9h-4V5" />
    <path d="M11 9l5-5" />
    <path d="M5 11h4v4" />
    <path d="M9 11l-5 5" />
  </svg>
)

const CloseIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M5 5l10 10" />
    <path d="M15 5L5 15" />
  </svg>
)

/**
 * Шапка панели: заголовок, поиск, счётчик фильтрации, разворот и закрытие.
 *
 * Создание сюда не входит — оно в строке инструментов списка. Рядом с
 * кнопками окна оно читалось как управление окном.
 *
 * Кнопки разворота и закрытия не меняют состояние панели сами — они просят об
 * этом хост через `postMessage`: размер iframe задаёт хост, а не страница.
 */
export const PanelHeader = ({
  mode,
  search,
  filteredSummary,
  layout,
  onToggleLayout,
}: {
  mode: 'list' | 'properties'
  search: { value: string; onChange: (query: string) => void }
  /** Показывается при активном поиске или фильтрах: сколько найдено из общего числа. */
  filteredSummary?: { shown: number; total: number } | null
  layout: PanelLayout
  onToggleLayout: (next: PanelLayout) => void
}) => {
  const { t } = useLocale()
  const isFull = layout === 'full'

  return (
    <header className="notes-panel__head">
      <h1 className="notes-panel__title">{t('notesPanel.title')}</h1>

      {mode === 'list' && (
        <div className="notes-panel__search-wrap">
          <input
            className="notes-panel__search"
            type="search"
            value={search.value}
            placeholder={t('notesPanel.searchPlaceholder')}
            aria-label={t('notesPanel.searchPlaceholder')}
            onChange={(event) => search.onChange(event.target.value)}
          />
          {filteredSummary && (
            <span className="notes-panel__search-count" aria-live="polite">
              {t('notesPanel.filteredCount', filteredSummary)}
            </span>
          )}
        </div>
      )}

      <div className="notes-panel__head-actions">
        <button
          type="button"
          className="notes-panel__icon-button"
          title={isFull ? t('notesPanel.collapse') : t('notesPanel.expand')}
          aria-label={isFull ? t('notesPanel.collapse') : t('notesPanel.expand')}
          onClick={() => {
            const next: PanelLayout = isFull ? 'compact' : 'full'
            onToggleLayout(next)
            requestLayout(next)
          }}
        >
          {isFull ? <CollapseIcon /> : <ExpandIcon />}
        </button>

        <button
          type="button"
          className="notes-panel__icon-button"
          title={t('notesPanel.close')}
          aria-label={t('notesPanel.close')}
          onClick={requestClose}
        >
          <CloseIcon />
        </button>
      </div>
    </header>
  )
}
