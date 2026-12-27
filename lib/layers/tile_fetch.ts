/**
 * Загрузка тайла подложки и превращение его в data URL.
 *
 * Страница Народной карты разрешает в `img-src` только свои домены и `data:`,
 * поэтому внешние тайлы приходят в MAIN-мир уже в виде data URL. Из
 * изолированного мира запрос уходит с Referer страницы редактора: серверы
 * вроде `tile.openstreetmap.org` отклоняют запросы без Referer.
 */

import { buildTileDataUrl } from './tile_data'

const TILE_FETCH_TIMEOUT_MS = 15_000
const TILE_MAX_BYTES = 10 * 1024 * 1024

export type TileFetchOptions = {
  referrerPolicy?: ReferrerPolicy
}

const normalizeImageContentType = (value: string | null): string | null => {
  const type = (value ?? '').split(';')[0].trim().toLowerCase()
  return type.startsWith('image/') ? type : null
}

/** Скачивает тайл и возвращает его как `data:`-URL. */
export const fetchTileAsDataUrl = async (
  url: string,
  options: TileFetchOptions = {},
): Promise<string> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TILE_FETCH_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: options.referrerPolicy ?? 'strict-origin-when-cross-origin',
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new Error('Тайл не загрузился')
    }
    if (response.headers.get('x-blocked')) {
      throw new Error('Тайл заблокирован сервером')
    }
    const contentType = normalizeImageContentType(response.headers.get('content-type'))
    if (!contentType) {
      throw new Error('Ответ не является изображением')
    }
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength === 0 || buffer.byteLength > TILE_MAX_BYTES) {
      throw new Error('Тайл пустой или слишком большой')
    }
    return buildTileDataUrl(buffer, contentType)
  } finally {
    clearTimeout(timer)
  }
}
