/**
 * Коды отказа, общие для фона и страниц расширения.
 *
 * `PERMISSION_REQUIRED` — расширению не хватает разрешения браузера на
 * домены Яндекса: оно выдаётся только кликом пользователя. `AUTH_REQUIRED` —
 * разрешения есть, но входа в Яндекс ID нет.
 */
import { getErrorCode } from '@/lib/errors'

export const PERMISSION_REQUIRED = 'PERMISSION_REQUIRED'
export const AUTH_REQUIRED = 'AUTH_REQUIRED'

export type DiskAccessError = typeof PERMISSION_REQUIRED | typeof AUTH_REQUIRED

/**
 * Отказ доступа, если ошибка пришла из слоя Диска.
 *
 * `401` от API значит «токен протух или отозван», а не сбой сети: панель
 * должна показать вход, а не «Не удалось загрузить заметки». Поэтому код
 * ошибки едет наверх как есть, вместе с человеческим текстом внутри.
 */
export const toDiskAccessError = (error: unknown): DiskAccessError | null => {
  const code = getErrorCode(error)
  if (code === AUTH_REQUIRED || code === PERMISSION_REQUIRED) return code
  return null
}
