/**
 * Поиск кадастрового объекта через background.
 *
 * Запрос к `nspd.gov.ru` идёт из фона: попап в iframe не имеет доступа к
 * `permissions` и не должен сам обращаться к внешнему сайту. Здесь только
 * сериализация сообщения и проверка ответа.
 */

import { browser } from 'wxt/browser'
import type { LayerGeometry } from './model'
import { type NspdCadastralSearchResult, SEARCH_NSPD_CADASTRAL_ACTION } from './protocol'

export type NspdSearchErrorCode = 'INVALID_NUMBER' | 'PERMISSION_REQUIRED' | 'NOT_FOUND' | 'FAILED'

export type NspdSearchResponse =
  | { ok: true; result: NspdCadastralSearchResult }
  | { ok: false; error: NspdSearchErrorCode }

const ERROR_CODES: readonly NspdSearchErrorCode[] = [
  'INVALID_NUMBER',
  'PERMISSION_REQUIRED',
  'NOT_FOUND',
  'FAILED',
]

const isGeometry = (value: unknown): value is LayerGeometry => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return Array.isArray(record.points) && Array.isArray(record.paths)
}

const isNumberPair = (value: unknown): value is [number, number] =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every((item) => typeof item === 'number' && Number.isFinite(item))

const isNumberQuad = (value: unknown): value is [number, number, number, number] =>
  Array.isArray(value) &&
  value.length === 4 &&
  value.every((item) => typeof item === 'number' && Number.isFinite(item))

const isSearchResult = (value: unknown): value is NspdCadastralSearchResult => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  if (typeof record.cadNumber !== 'string' || !record.cadNumber) return false
  if (!isGeometry(record.geometry)) return false
  if (typeof record.featureCount !== 'number' || !Number.isFinite(record.featureCount)) {
    return false
  }
  return isNumberQuad(record.bbox) && isNumberPair(record.center)
}

const toErrorCode = (value: unknown): NspdSearchErrorCode => {
  if (typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value)) {
    return value as NspdSearchErrorCode
  }
  return 'FAILED'
}

/** Просит background найти объект НСПД по кадастровому номеру. */
export const searchNspdCadastralThroughBackground = async (
  query: string,
): Promise<NspdSearchResponse> => {
  try {
    const response = (await browser.runtime.sendMessage({
      action: SEARCH_NSPD_CADASTRAL_ACTION,
      query,
    })) as { ok?: unknown; result?: unknown; error?: unknown } | null | undefined
    if (response?.ok === true && isSearchResult(response.result)) {
      return { ok: true, result: response.result }
    }
    return { ok: false, error: toErrorCode(response?.error) }
  } catch (error: unknown) {
    console.warn('[yamapper] NSPD search message failed:', error)
    return { ok: false, error: 'FAILED' }
  }
}
