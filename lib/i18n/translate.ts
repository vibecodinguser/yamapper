import type { Locale } from '@/lib/i18n/locale.types'
import { enMessages } from './messages/en'
import { ruMessages } from './messages/ru'
import type { InterpolationParams, MessageKey, Messages } from './messages/types'
import type { TranslateFn } from './types'

const messagesByLocale: Record<Locale, Messages> = {
  ru: ruMessages,
  en: enMessages,
}

const readMessageField = (
  section: Record<string, string>,
  fieldName: string,
): string | undefined => {
  if (!Object.hasOwn(section, fieldName)) return undefined
  const value: unknown = Reflect.get(section, fieldName)
  return typeof value === 'string' ? value : undefined
}

/**
 * Достаёт сообщение по пути из одного или нескольких уровней вложенности,
 * например `goTo.layer.satellite`. Ошибка на месте: отсутствующий ключ
 * должен падать в тестах, а не тихо подставлять сам ключ в интерфейс.
 */
const getNestedMessage = (messages: Messages, key: MessageKey): string => {
  const path = key.split('.')
  let current: unknown = messages
  for (const segment of path) {
    if (typeof current !== 'object' || current === null) {
      throw new Error(`Missing i18n message: ${key}`)
    }
    current = Reflect.get(current, segment)
  }
  if (typeof current !== 'string') {
    throw new Error(`Missing i18n message: ${key}`)
  }
  return current
}

const interpolate = (template: string, params?: InterpolationParams): string => {
  if (!params) return template
  return template.replace(/\{(\w+)}/g, (_match, key: string) => {
    const value = params[key]
    return value === undefined ? `{${key}}` : String(value)
  })
}

const translateWithMessages = (
  messages: Messages,
  key: MessageKey,
  params?: InterpolationParams,
): string => interpolate(getNestedMessage(messages, key), params)

const translatorsByLocale: Record<Locale, TranslateFn> = {
  ru: (key, params) => translateWithMessages(ruMessages, key, params),
  en: (key, params) => translateWithMessages(enMessages, key, params),
}

export const createTranslator = (locale: Locale): TranslateFn => translatorsByLocale[locale]

export const getGoToSourceDisplayName = (name: string, locale: Locale): string => {
  const sourceNames = messagesByLocale[locale].goToSources
  return readMessageField(sourceNames, name) ?? name
}
