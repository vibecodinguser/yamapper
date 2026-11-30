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
       * Справка — нативная иконка `nk-icon_id_info` из шапки редактора: тот же
       * глиф 22px и тот же цвет (`--icon-color`: `#666` в светлой теме,
       * `#bfbfbf` в тёмной). Стоит в левой колонке сетки — там, где в нативной
       * шапке боковой панели иконка действия, — и зеркалит закрытие справа.
       */}
      <a
        className="header-help-btn nk-grid__col nk-icon nk-icon_id_info nk-icon_align_auto nk-icon_interactive"
        href={DOCS_SITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        title={t('header.help')}
        aria-label={t('header.help')}
      >
        <svg
          viewBox="0 0 22 22"
          fill="none"
          aria-hidden="true"
          focusable="false"
          className="header-help-icon"
        >
          {/* Дословный контур нативного `nk-icon_id_info` из шапки редактора. */}
          <path
            fill="currentColor"
            fillRule="evenodd"
            clipRule="evenodd"
            d="M21 11c0 5.523-4.477 10-10 10S1 16.523 1 11 5.477 1 11 1s10 4.477 10 10m-2 0a8 8 0 1 1-16 0 8 8 0 0 1 16 0m-8.538 5.504c-1.025 0-1.362-.628-1.362-1.21 0-.244.077-.611.138-.825l1.07-4.612H9.056a.25.25 0 0 1-.243-.307l.076-.325a.35.35 0 0 1 .28-.265l2.838-.5a.5.5 0 0 1 .573.608l-1.44 5.982a.189.189 0 0 0 .33.164l1.165-1.425a.322.322 0 0 1 .514.386l-.7 1.013c-.734 1.07-1.407 1.316-1.988 1.316m.338-9.862c0 .505.398.933 1.102.933.688 0 1.193-.383 1.346-.995.03-.122.046-.26.046-.367 0-.505-.398-.933-1.102-.933-.673 0-1.193.382-1.346.994-.03.123-.046.26-.046.368"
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
