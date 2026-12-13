/* jshint esversion: 11, module: true */
/* exported createTranslator, getGoToSourceDisplayName */

import { enMessages } from './messages/en'
import { ruMessages } from './messages/ru'

const messagesByLocale = {
  ru: ruMessages,
  en: enMessages,
}

const readMessageField = (section, fieldName) => {
  let field
  if (section && Object.hasOwn(section, fieldName)) {
    const value = Reflect.get(section, fieldName)
    if (typeof value === 'string') {
      field = value
    }
  }
  return field
}

/**
 * Достаёт сообщение по пути из одного или нескольких уровней вложенности,
 * например `goTo.layer.satellite`. Ошибка на месте: отсутствующий ключ
 * должен падать в тестах, а не тихо подставлять сам ключ в интерфейс.
 */
const getNestedMessage = (messages, key) => {
  const path = key.split('.')
  let current = messages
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

const replaceInterpolationParam = (params, _match, key) => {
  const value = params[key]
  let replacement
  if (value === undefined) {
    replacement = `{${key}}`
  } else {
    replacement = String(value)
  }
  return replacement
}

const interpolate = (template, params) => {
  let result = template
  if (params) {
    const replacer = replaceInterpolationParam.bind(undefined, params)
    result = template.replace(/\{(\w+)}/g, replacer)
  }
  return result
}

const translateWithMessages = (messages, key, params) => {
  const message = getNestedMessage(messages, key)
  return interpolate(message, params)
}

function translateRuMessages(key, params) {
  return translateWithMessages(ruMessages, key, params)
}

function translateEnMessages(key, params) {
  return translateWithMessages(enMessages, key, params)
}

const translatorsByLocale = {
  ru: translateRuMessages,
  en: translateEnMessages,
}

// noinspection JSUnusedGlobalSymbols
export function createTranslator(locale) {
  return translatorsByLocale[locale]
}

// noinspection JSUnusedGlobalSymbols
export function getGoToSourceDisplayName(name, locale) {
  const sourceNames = messagesByLocale[locale].goToSources
  const localized = readMessageField(sourceNames, name)
  return localized ?? name
}
