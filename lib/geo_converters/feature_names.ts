import type { Feature } from 'geojson'

export const FEATURE_NAME_KEYS = ['name', 'title', 'NAME', 'TITLE', 'Name'] as const

const FEATURE_NAME_KEY_SET = new Set<string>(FEATURE_NAME_KEYS)

const getTrimmedNonEmptyString = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.length > 0) {
      return trimmed
    }
  }
  return undefined
}

/** Есть ли у Feature явный ключ имени — даже если его значение пустое. */
export const hasFeatureNameKey = (feature: Feature): boolean => {
  const props = feature.properties
  if (!props) return false
  return FEATURE_NAME_KEYS.some((key) => Object.hasOwn(props, key))
}

/**
 * Извлекает каноническое имя объекта из свойств GeoJSON Feature (чистая функция).
 */
export const extractFeatureName = (feature: Feature): string | undefined => {
  const props = feature.properties
  if (!props) return undefined

  for (const key of FEATURE_NAME_KEYS) {
    const name = getTrimmedNonEmptyString(props[key])
    if (name !== undefined) {
      return name
    }
  }

  return undefined
}

const hasAttributeValue = (value: unknown): boolean =>
  value !== null && value !== undefined && (typeof value !== 'string' || value.trim().length > 0)

/**
 * Ключи свойств, которые не используются для названия и не переносятся в
 * Блокнот. Пустые значения не считаются потерей данных.
 */
export const collectIgnoredAttributeKeys = (properties: unknown): string[] => {
  if (typeof properties !== 'object' || properties === null) return []
  return Object.entries(properties)
    .filter(([key, value]) => !FEATURE_NAME_KEY_SET.has(key) && hasAttributeValue(value))
    .map(([key]) => key)
}
