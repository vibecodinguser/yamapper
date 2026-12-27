/**
 * Превращение байтов тайла в data URL.
 *
 * Страница Народной карты разрешает в `img-src` только свои домены и `data:`,
 * поэтому внешние тайлы приходят в MAIN-мир уже в виде data URL.
 */

export const arrayBufferToBase64 = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}

export const buildTileDataUrl = (buffer: ArrayBuffer, contentType: string): string =>
  `data:${contentType};base64,${arrayBufferToBase64(buffer)}`
