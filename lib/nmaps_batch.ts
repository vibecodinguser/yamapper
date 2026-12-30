/**
 * Общий транспорт batch-запросов API Народной карты.
 *
 * Используется и трекером объектов, и экспортом объекта. Запрос идёт из
 * content script: cookies браузера отправляются автоматически, а CSRF-токен
 * приходит из MAIN world (см. `lib/object_tracker/csrf_capture.ts`).
 */

/** Один вызов внутри batch-запроса. */
export interface BatchCall {
  method: string
  params: Record<string, unknown>
}

export interface BatchError {
  type: string
  message?: string
}

export interface BatchResult {
  data?: unknown
  error?: BatchError
}

/** Транспорт batch-запроса: подменяется в тестах. */
export type BatchTransport = (calls: BatchCall[], token: string) => Promise<BatchResult[]>

export const BATCH_ENDPOINT = '/api/v2/batch'

const BASE_PARAMS = { token: '', branch: '0' } as const

/** Вызов самого объекта: проверка существования, названия и геометрии. */
export const getGeoObjectCall = (objectId: string): BatchCall => ({
  method: 'editor/getGeoObject',
  params: { id: objectId, ...BASE_PARAMS },
})

/**
 * Разбирает тело ответа batch.
 *
 * Сервер всегда отвечает 200, а ошибки кладёт внутрь элемента массива,
 * поэтому проверять HTTP-статус недостаточно.
 */
export const parseBatchResponse = (text: string): BatchResult[] => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return []
  }

  if (!parsed || typeof parsed !== 'object') {
    return []
  }

  const data = (parsed as { data?: unknown }).data
  if (!Array.isArray(data)) {
    return []
  }

  return data.map((item): BatchResult => {
    if (!item || typeof item !== 'object') {
      return {}
    }
    const record = item as Record<string, unknown>

    if (record.error && typeof record.error === 'object') {
      const error = record.error as Record<string, unknown>
      return {
        error: {
          type: typeof error.type === 'string' ? error.type : 'UNKNOWN',
          message: typeof error.message === 'string' ? error.message : undefined,
        },
      }
    }

    return { data: record.data }
  })
}

/** Проверяет, что ошибка означает отсутствие объекта, а не сбой запроса. */
export const isMissingObjectError = (errorType: string | undefined): boolean =>
  errorType === 'ERR_MISSING_OBJECT'

/** Сервер ответил 429: слишком много запросов, опрос нужно притормозить. */
export class RateLimitedError extends Error {
  /** Сколько миллисекунд просил подождать сервер (`Retry-After`), если он это указал. */
  readonly retryAfterMs: number | null

  constructor(retryAfterMs: number | null = null) {
    super('batch rate limited')
    this.name = 'RateLimitedError'
    this.retryAfterMs = retryAfterMs
  }
}

/** Сервер ответил неуспешным HTTP-статусом (кроме 403 и 429). */
export class BatchHttpError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`batch failed: HTTP ${status}`)
    this.name = 'BatchHttpError'
    this.status = status
  }
}

/**
 * Читает `Retry-After`: сервер может прислать секунды или HTTP-дату.
 * Возвращает миллисекунды либо `null`, если заголовка нет или он непонятен.
 */
export const parseRetryAfter = (value: string | null, now = Date.now()): number | null => {
  if (!value) {
    return null
  }

  const trimmed = value.trim()
  if (/^\d+$/u.test(trimmed)) {
    return Number(trimmed) * 1000
  }

  const date = Date.parse(trimmed)
  if (Number.isNaN(date)) {
    return null
  }
  return Math.max(0, date - now)
}

/** Создаёт транспорт batch через `fetch` страницы. */
export const createFetchTransport = (fetchFn: typeof fetch): BatchTransport => {
  return async (calls, token) => {
    const headers: Record<string, string> = {
      'content-type': 'text/plain;charset=UTF-8',
      'x-lang': 'ru',
    }
    if (token) {
      headers['x-csrf-token'] = token
    }

    const response = await fetchFn(BATCH_ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify(calls),
      credentials: 'include',
    })

    if (response.status === 403) {
      throw new CsrfTokenRejectedError()
    }

    if (response.status === 429) {
      throw new RateLimitedError(parseRetryAfter(response.headers.get('retry-after')))
    }

    if (!response.ok) {
      throw new BatchHttpError(response.status)
    }

    return parseBatchResponse(await response.text())
  }
}

/** Токен не принят: обычно протух, нужно перечитать из нового запроса приложения. */
export class CsrfTokenRejectedError extends Error {
  constructor() {
    super('CSRF token rejected')
    this.name = 'CsrfTokenRejectedError'
  }
}
