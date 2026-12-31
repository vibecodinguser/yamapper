import type { Locale } from '@/lib/i18n/locale.types'

export type { Locale }

export const DEFAULT_LOCALE: Locale = 'ru'

export const isLocale = (value: unknown): value is Locale => value === 'ru' || value === 'en'

export const localeFromUiLanguage = (uiLanguage: string): Locale =>
  uiLanguage.toLowerCase().startsWith('ru') ? 'ru' : 'en'
