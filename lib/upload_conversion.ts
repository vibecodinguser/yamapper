import type { CrsSelection } from '@/lib/crs'
import { type GeoConvertResult, processGeoFile } from '@/lib/geo_converters'
import type {
  ConversionWorkerRequest,
  ConversionWorkerResponse,
} from './upload_conversion_protocol'

/** Файлы меньше этого размера быстрее разбираются на основном потоке. */
export const CONVERSION_WORKER_THRESHOLD_BYTES = 1024 * 1024

export const shouldUseConversionWorker = (file: File): boolean => {
  if (typeof Worker === 'undefined') return false
  const size = typeof file.size === 'number' ? file.size : 0
  return size >= CONVERSION_WORKER_THRESHOLD_BYTES
}

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'AbortError' || error.message === 'Aborted')

const convertInWorker = ({
  file,
  crs,
  signal,
  prepareForUpload,
}: {
  file: File
  crs?: CrsSelection
  signal?: AbortSignal
  prepareForUpload?: boolean
}): Promise<GeoConvertResult> =>
  new Promise<GeoConvertResult>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }

    const worker = new Worker(new URL('./upload_conversion_worker.ts', import.meta.url), {
      type: 'module',
    })
    const id = crypto.randomUUID()
    let settled = false

    const cleanup = (): void => {
      settled = true
      signal?.removeEventListener('abort', handleAbort)
      worker.onmessage = null
      worker.onerror = null
      worker.onmessageerror = null
    }

    const finishWithError = (error: unknown): void => {
      if (settled) return
      cleanup()
      worker.terminate()
      reject(error)
    }

    const handleAbort = (): void => {
      finishWithError(new DOMException('Aborted', 'AbortError'))
    }

    signal?.addEventListener('abort', handleAbort, { once: true })
    worker.onmessage = (event: MessageEvent<ConversionWorkerResponse>) => {
      if (settled || event.data.id !== id) return
      cleanup()
      worker.terminate()
      resolve(event.data.result)
    }
    worker.onerror = (event) => {
      finishWithError(new Error(event.message || 'Ошибка Web Worker конвертации'))
    }
    worker.onmessageerror = () => {
      finishWithError(new Error('Не удалось прочитать ответ Web Worker конвертации'))
    }

    file
      .arrayBuffer()
      .then((buffer) => {
        if (settled) return
        const request: ConversionWorkerRequest = {
          id,
          buffer,
          fileName: file.name,
          crs,
          prepareForUpload,
        }
        worker.postMessage(request, [buffer])
      })
      .catch(finishWithError)
  })

/**
 * Конвертирует файл: тяжёлые — в Web Worker, чтобы не блокировать интерфейс,
 * остальные — на текущем потоке. Если Worker недоступен (service worker,
 * ограничения окружения), используется обычный путь.
 */
export const convertGeoFile = async ({
  file,
  crs,
  signal,
  prepareForUpload,
}: {
  file: File
  crs?: CrsSelection
  signal?: AbortSignal
  prepareForUpload?: boolean
}): Promise<GeoConvertResult> => {
  if (shouldUseConversionWorker(file)) {
    try {
      return await convertInWorker({ file, crs, signal, prepareForUpload })
    } catch (error) {
      if (signal?.aborted || isAbortError(error)) throw error
    }
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }
  const buffer = await file.arrayBuffer()
  return processGeoFile({ buffer, fileName: file.name, crs, prepareForUpload })
}
