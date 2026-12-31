import type { Locale } from '@/lib/i18n/locale.types'
import { createTranslator } from '@/lib/i18n/translate'

const getUploadCompletePrefix = (locale: Locale): string => {
  const translate = createTranslator(locale)
  const summary = translate('upload.uploadCompleteSummary')
  return summary.split(':')[0] ?? ''
}

const getUploadCompletePrefixes = (locale: Locale): string[] => [
  getUploadCompletePrefix(locale),
  getUploadCompletePrefix('ru'),
]

const messageMatchesUploadCompletePrefix = (message: string, prefix: string): boolean =>
  Boolean(prefix) && message.startsWith(`${prefix}:`)

export const isUploadCompleteMessage = (message: string, locale: Locale): boolean =>
  getUploadCompletePrefixes(locale).some((prefix) =>
    messageMatchesUploadCompletePrefix(message, prefix),
  )
