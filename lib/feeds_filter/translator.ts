import {
  createTranslator,
  getNativeLocaleSnapshot,
  readNativeLocale,
  type TranslateFn,
} from '@/lib/i18n'

/**
 * Переводчик фильтров ленты.
 *
 * В редакторе язык берём с `lang` страницы; в тестовом/начальном окружении без
 * атрибута используем последний известный язык (по умолчанию русский), чтобы
 * не зависеть от языка браузера до загрузки нативного редактора.
 */
export const getFeedsFilterTranslator = (): TranslateFn => {
  const hasPageLang = typeof document !== 'undefined' && Boolean(document.documentElement.lang)
  return createTranslator(hasPageLang ? readNativeLocale() : getNativeLocaleSnapshot())
}
