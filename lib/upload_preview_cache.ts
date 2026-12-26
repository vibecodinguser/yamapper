import { type GeoConvertResult, processGeoFile } from '@/lib/geo_converters'
import type { ProcessResult } from '@/lib/nmap_index'

/**
 * Результаты локальной конвертации для предпросмотра и загрузки.
 *
 * Ключ — сам объект `File`: предпросмотр и загрузка получают одни и те же
 * файлы из выбранных, поэтому парсинг не повторяется, а WeakMap не держит
 * удалённые из списка файлы в памяти.
 */
const previewConversions = new WeakMap<File, ProcessResult>()
const pendingConversions = new WeakMap<File, Promise<GeoConvertResult>>()

export const getPreviewConversion = (file: File): ProcessResult | undefined => {
  return previewConversions.get(file)
}

export const setPreviewConversion = (file: File, result: ProcessResult): void => {
  previewConversions.set(file, result)
}

/**
 * Конвертирует файл один раз на объект `File`.
 *
 * Повторный вызов (в том числе во время ещё идущей конвертации) получает тот
 * же результат или промис: предпросмотр и загрузка не парсят файл дважды.
 */
export const loadPreviewConversion = (file: File): Promise<GeoConvertResult> => {
  const cached = previewConversions.get(file)
  if (cached) {
    return Promise.resolve({ ok: true, value: cached })
  }

  const pending = pendingConversions.get(file)
  if (pending) return pending

  const promise = (async (): Promise<GeoConvertResult> => {
    const buffer = await file.arrayBuffer()
    const result = await processGeoFile({ buffer, fileName: file.name })
    if (result.ok) {
      previewConversions.set(file, result.value)
    }
    return result
  })().catch((error: unknown) => {
    pendingConversions.delete(file)
    throw error
  })

  pendingConversions.set(file, promise)
  return promise
}
