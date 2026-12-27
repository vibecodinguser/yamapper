/**
 * Необязательные разрешения на хосты тайловых подложек.
 *
 * Страница Народной карты запрещает загружать чужие картинки своей CSP, а
 * изолированный мир может скачать тайл с любого HTTPS-хоста только при
 * разрешении на этот хост (или если сервер сам отдаёт CORS). Разрешение
 * запрашивается под жест пользователя в момент добавления подложки.
 */

import { browser } from 'wxt/browser'

/** Шаблон разрешения `https://host/*` для адреса подложки. */
export const tileOriginPatternFromUrl = (rawUrl: string): string | null => {
  const sample = rawUrl
    .trim()
    .replaceAll('{s}', 'a')
    .replaceAll('{z}', '0')
    .replaceAll('{x}', '0')
    .replaceAll('{y}', '0')
  let parsed: URL
  try {
    parsed = new URL(sample)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || !parsed.host) return null
  return `${parsed.protocol}//${parsed.host}/*`
}

/**
 * Просит доступ к хосту тайлов; отказ не мешает добавить слой.
 *
 * `permissions.request` вызывается сразу, без предварительного `await`:
 * браузер требует, чтобы запрос шёл в рамках жеста пользователя.
 */
export const requestTileHostPermission = async (rawUrl: string): Promise<boolean> => {
  const origin = tileOriginPatternFromUrl(rawUrl)
  if (!origin) return false
  try {
    return await browser.permissions.request({ origins: [origin] })
  } catch {
    return false
  }
}
