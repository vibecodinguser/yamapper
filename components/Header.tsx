import { useLocale } from '@/hooks/useLocale'
import { DOCS_SITE_URL } from '@/lib/docs_url'
import { requestCloseSettingsPopup } from '@/lib/settings_popup_notify'

/**
 * Шапка панели — как нативная шапка боковой панели редактора
 * (`.nk-sidebar-header-view`): заголовок по центру и иконка закрытия справа.
 *
 * Классы повторяют нативные, но их стили живут в CSS редактора, недоступном в
 * iframe панели, поэтому вид задаётся в `uploader.css` теми же числами, что
 * намерены у редактора: высота 46px (`12px` отступа + строка `22px`),
 * заголовок `16px/22px` шириной `312px` со сдвигом `32px`, иконка `22px`.
 *
 * Пользователя (аватар, имя, «Выйти») здесь нет: он уже показан в шапке
 * самого редактора, и дублировать его незачем.
 *
 * Кнопка закрытия нужна потому, что попап перекрывает карту, а закрыть его
 * иначе можно только повторным кликом по кнопке в шапке редактора — то есть
 * уйти из попапа, чтобы его убрать.
 *
 * Закрытие идёт через `requestCloseSettingsPopup`: попап живёт в DOM страницы
 * карты, а не в самой панели, поэтому панель посылает `postMessage` родителю,
 * и хост попапа убирает узел. Напрямую убрать родительский iframe страница
 * расширения не может — она в другом документе.
 */
export const Header = () => {
  const { t } = useLocale()

  return (
    <header className="sidepanel-header nk-sidebar-header-view nk-grid nk-section nk-section_level_1">
      {/*
       * Справка — нативная иконка `nk-icon_id_editor-help` из шапки боковой
       * панели редактора: тот же глиф 22px в колонке сетки 24px. Цвет —
       * нативный `nk-icon_colored`: `#4da6ff`, при наведении `#ff7070`
       * (в редакторе так ведут себя все цветные иконки-ссылки).
       */}
      <a
        className="header-help-btn nk-grid__col nk-icon nk-icon_id_editor-help nk-icon_align_auto nk-icon_colored nk-icon_interactive"
        href={DOCS_SITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        title={t('header.help')}
        aria-label={t('header.help')}
      >
        <svg viewBox="0 0 22 22" aria-hidden="true" focusable="false" className="header-help-icon">
          {/* Дословный контур нативного `nk-icon_id_editor-help`. */}
          <path
            fillRule="evenodd"
            d="M11 21c5.523 0 10-4.477 10-10S16.523 1 11 1 1 5.477 1 11s4.477 10 10 10m0-1.8c4.529 0 8.2-3.671 8.2-8.2S15.529 2.8 11 2.8 2.8 6.471 2.8 11s3.671 8.2 8.2 8.2m-.115-13.152q1.434 0 2.384.686c.95.686.949 1.134.949 2.031q0 .825-.413 1.39-.242.344-.927.876l-.451.349a1.37 1.37 0 0 0-.489.667q-.033.104-.053.258c-.035.27-.25.491-.523.491h-.703a.484.484 0 0 1-.49-.517q.054-.663.175-.965.165-.41.851-.943l.463-.362q.228-.171.368-.375a1.28 1.28 0 0 0 .254-.768q0-.483-.282-.879c-.282-.396-.532-.397-1.031-.397q-.736 0-1.044.489-.161.256-.238.523c-.077.265-.294.493-.57.493h-.812c-.285 0-.515-.238-.474-.52q.207-1.402 1.215-2.044.749-.483 1.841-.483M10 14.5a.5.5 0 0 1 .5-.5h1a.5.5 0 0 1 .5.5v1a.5.5 0 0 1-.5.5h-1a.5.5 0 0 1-.5-.5z"
          />
        </svg>
        <span className="header-help-label">{t('header.help')}</span>
      </a>

      <div className="header-title nk-sidebar-header-view__title nk-sidebar-header-view__title_centered nk-grid__col nk-grid__col_span_10">
        {t('settings.title')}
      </div>

      <button
        type="button"
        className="header-close-btn nk-icon nk-icon_id_close nk-icon_align_auto nk-icon_interactive"
        title={t('header.closeSidebar')}
        aria-label={t('header.closeSidebar')}
        onClick={requestCloseSettingsPopup}
      >
        {/*
         * Глиф — дословно нативный `nk-icon_id_close`: тонкий крест `1px` на
         * боксе 22px, залитый `currentColor`. Свой крест штрихом рисовал
         * заметно более толстую и короткую иконку, чем в редакторе.
         */}
        <svg viewBox="0 0 22 22" aria-hidden="true" focusable="false" className="header-close-icon">
          <path
            d="m9.586 11-5.44-5.44a.5.5 0 0 1 0-.706l.708-.708a.5.5 0 0 1 .707 0L11 9.586l5.44-5.44a.5.5 0 0 1 .706 0l.708.708a.5.5 0 0 1 0 .707L12.414 11l5.44 5.44a.5.5 0 0 1 0 .706l-.708.708a.5.5 0 0 1-.707 0L11 12.414l-5.44 5.44a.5.5 0 0 1-.706 0l-.708-.708a.5.5 0 0 1 0-.707z"
            fill="currentColor"
          />
        </svg>
      </button>
    </header>
  )
}
