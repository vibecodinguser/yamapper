import { type CrsSelection, crsSelectionKey } from '@/lib/crs'
import type { GeoConvertResult } from '@/lib/geo_converters'
import type { ProcessResult } from '@/lib/nmap_index'
import { convertGeoFile } from '@/lib/upload_conversion'

/**
 * Результаты локальной конвертации для предпросмотра и загрузки.
 *
 * Ключ — сам объект `File` и выбранная система координат: предпросмотр и
 * загрузка получают одни и те же файлы из выбранных, поэтому парсинг не
 * повторяется, а WeakMap не держит удалённые из списка файлы в памяти. При
 * смене CRS результат пересчитывается.
 */
const previewConversions = new WeakMap<File, Map<string, ProcessResult>>()
const pendingConversions = new WeakMap<File, Map<string, Promise<GeoConvertResult>>>()

const getMapValue = <T>(
  map: WeakMap<File, Map<string, T>>,
  file: File,
  key: string,
): T | undefined => map.get(file)?.get(key)

const setMapValue = <T>(
  map: WeakMap<File, Map<string, T>>,
  file: File,
  key: string,
  value: T,
): void => {
  const existing = map.get(file) ?? new Map<string, T>()
  existing.set(key, value)
  map.set(file, existing)
}

const deleteMapValue = <T>(map: WeakMap<File, Map<string, T>>, file: File, key: string): void => {
  map.get(file)?.delete(key)
}

export const getPreviewConversion = (file: File, crs?: CrsSelection): ProcessResult | undefined => {
  return getMapValue(previewConversions, file, crsSelectionKey(crs))
}

export const setPreviewConversion = (
  file: File,
  result: ProcessResult,
  crs?: CrsSelection,
): void => {
  setMapValue(previewConversions, file, crsSelectionKey(crs), result)
}

/**
 * Конвертирует файл один раз на объект `File` и выбранную CRS.
 *
 * Повторный вызов (в том числе во время ещё идущей конвертации) получает тот
 * же результат или промис: предпросмотр и загрузка не парсят файл дважды.
 */
export const loadPreviewConversion = (
  file: File,
  crs?: CrsSelection,
  signal?: AbortSignal,
): Promise<GeoConvertResult> => {
  const key = crsSelectionKey(crs)
  const cached = getMapValue(previewConversions, file, key)
  if (cached) {
    return Promise.resolve({ ok: true, value: cached })
  }

  const pending = getMapValue(pendingConversions, file, key)
  if (pending) return pending

  const promise = (async (): Promise<GeoConvertResult> => {
    const result = await convertGeoFile({ file, crs, signal })
    if (result.ok) {
      setPreviewConversion(file, result.value, crs)
    }
    return result
  })()
    .catch((error: unknown) => {
      deleteMapValue(pendingConversions, file, key)
      throw error
    })
    .finally(() => {
      deleteMapValue(pendingConversions, file, key)
    })

  setMapValue(pendingConversions, file, key, promise)
  if (signal) {
    // Отменённый промис не должен оставаться в кэше ожидающих: иначе
    // повторный запуск с тем же файлом и CRS получит уже отклонённый промис.
    const onAbort = (): void => {
      deleteMapValue(pendingConversions, file, key)
    }
    if (signal.aborted) {
      onAbort()
    } else {
      signal.addEventListener('abort', onAbort, { once: true })
      const removeListener = (): void => {
        signal.removeEventListener('abort', onAbort)
      }
      void promise.then(removeListener, removeListener)
    }
  }
  return promise
}
