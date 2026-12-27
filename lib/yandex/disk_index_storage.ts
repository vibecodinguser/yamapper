import { ERR_NETWORK, ProcessingError } from '@/lib/errors'
import type { NmapIndex } from '@/lib/nmap_index'
import { assertAllowedDiskHref } from '@/lib/yandex/disk_url'
import { safeFetch, throwIfUnauthorized } from './auth'
import { API_BASE_URL } from './constants'
import { toDiskApiPath } from './disk_path_utils'

/** Предохранитель от случайной записи гигантского index.json на Диск. */
export const MAX_INDEX_JSON_BYTES = 10 * 1024 * 1024
const INDEX_WRITE_MIN_INTERVAL_MS = 300
const UPLOAD_RETRY_DELAYS_MS = [200, 600, 1500]
const TRANSIENT_STATUSES = new Set([409, 423, 429, 503])

const isTransientStatus = (status: number): boolean => TRANSIENT_STATUSES.has(status)

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

let lastIndexWriteStartedAt = -Number.POSITIVE_INFINITY
let indexWriteQueue: Promise<void> = Promise.resolve()

/**
 * Сериализует записи index.json и ограничивает частоту обращений к Диску:
 * две быстрые операции (загрузка и откат) не должны одновременно перезаписывать
 * один и тот же файл.
 */
const runIndexWriteExclusive = async <T>(
  task: () => Promise<T>,
  minIntervalMs: number,
): Promise<T> => {
  const previous = indexWriteQueue
  let release: () => void = () => {}
  indexWriteQueue = new Promise<void>((resolve) => {
    release = resolve
  })
  await previous
  try {
    const waitMs = lastIndexWriteStartedAt + minIntervalMs - Date.now()
    if (waitMs > 0) await delay(waitMs)
    lastIndexWriteStartedAt = Date.now()
    return await task()
  } finally {
    release()
  }
}

const readRevision = (meta: unknown): string | null => {
  if (!meta || typeof meta !== 'object') return null
  const record = meta as Record<string, unknown>
  for (const key of ['revision', 'etag', 'md5', 'sha256']) {
    const value = record[key]
    if (typeof value === 'string' && value !== '') return `${key}:${value}`
    if (typeof value === 'number' && Number.isFinite(value)) return `${key}:${value}`
  }
  return null
}

/** Ревизия index.json из метаданных ресурса; `null`, если файла ещё нет. */
export const getIndexJsonRevision = async ({
  folderPath,
  headers,
}: {
  folderPath: string
  headers: Record<string, string>
}): Promise<string | null> => {
  const filePath = `${folderPath}/index.json`
  const diskPath = toDiskApiPath(filePath)
  const searchParams = new URLSearchParams({ path: diskPath })
  const response = await safeFetch(`${API_BASE_URL}?${searchParams}`, { headers })

  if (response.status === 404) {
    return null
  }
  throwIfUnauthorized(response.status, 'Проверка index.json')
  if (!response.ok) {
    throw new ProcessingError(
      ERR_NETWORK,
      `Не удалось проверить index.json: ${response.statusText}`,
    )
  }
  try {
    return readRevision(await response.json())
  } catch {
    return null
  }
}

export const downloadIndexJson = async ({
  folderPath,
  headers,
}: {
  folderPath: string
  headers: Record<string, string>
}): Promise<NmapIndex | null> => {
  const filePath = `${folderPath}/index.json`
  const diskPath = toDiskApiPath(filePath)
  const searchParams = new URLSearchParams({ path: diskPath })
  const downloadMeta = await safeFetch(`${API_BASE_URL}/download?${searchParams}`, { headers })

  if (downloadMeta.status === 404) {
    return null
  }
  if (!downloadMeta.ok) {
    throw new ProcessingError(
      ERR_NETWORK,
      `Не удалось получить index.json: ${downloadMeta.statusText}`,
    )
  }

  const { href } = (await downloadMeta.json()) as { href?: string }
  if (href === undefined || href === null || href === '') {
    throw new ProcessingError(ERR_NETWORK, 'Не удалось получить ссылку на скачивание index.json')
  }

  assertAllowedDiskHref(href)
  const fileResponse = await safeFetch(href)
  if (!fileResponse.ok) {
    throw new ProcessingError(ERR_NETWORK, 'Не удалось скачать index.json')
  }

  try {
    return (await fileResponse.json()) as NmapIndex
  } catch {
    throw new ProcessingError(ERR_NETWORK, 'Не удалось разобрать index.json')
  }
}

const requestUploadHref = async ({
  filePath,
  headers,
}: {
  filePath: string
  headers: Record<string, string>
}): Promise<string> => {
  const searchParams = new URLSearchParams({
    path: toDiskApiPath(filePath),
    overwrite: 'true',
  })

  for (let attempt = 0; ; attempt += 1) {
    const response = await safeFetch(`${API_BASE_URL}/upload?${searchParams}`, { headers })
    if (isTransientStatus(response.status) && attempt < UPLOAD_RETRY_DELAYS_MS.length) {
      await delay(UPLOAD_RETRY_DELAYS_MS[attempt])
      continue
    }
    throwIfUnauthorized(response.status, 'Загрузка index.json')
    if (!response.ok) {
      throw new ProcessingError(
        ERR_NETWORK,
        `Не удалось получить URL загрузки: ${response.statusText}`,
      )
    }

    const { href } = (await response.json()) as { href?: string }
    if (href === undefined || href === null || href === '') {
      throw new ProcessingError(ERR_NETWORK, 'Не удалось получить ссылку на загрузку index.json')
    }
    assertAllowedDiskHref(href)
    return href
  }
}

const uploadFileBytes = async ({
  filePath,
  headers,
  body,
}: {
  filePath: string
  headers: Record<string, string>
  body: Uint8Array
}): Promise<void> => {
  for (let attempt = 0; ; attempt += 1) {
    const href = await requestUploadHref({ filePath, headers })
    const response = await safeFetch(href, {
      method: 'PUT',
      body: body as unknown as BodyInit,
    })

    if (response.ok) return
    if (isTransientStatus(response.status) && attempt < UPLOAD_RETRY_DELAYS_MS.length) {
      await delay(UPLOAD_RETRY_DELAYS_MS[attempt])
      continue
    }
    throwIfUnauthorized(response.status, 'Загрузка index.json')
    throw new ProcessingError(ERR_NETWORK, `Ошибка загрузки index.json: ${response.statusText}`)
  }
}

const moveIndexFile = async ({
  from,
  to,
  headers,
}: {
  from: string
  to: string
  headers: Record<string, string>
}): Promise<void> => {
  const searchParams = new URLSearchParams({
    from: toDiskApiPath(from),
    path: toDiskApiPath(to),
    overwrite: 'true',
  })

  for (let attempt = 0; ; attempt += 1) {
    const response = await safeFetch(`${API_BASE_URL}/move?${searchParams}`, {
      method: 'POST',
      headers,
    })
    if (response.ok) return
    if (isTransientStatus(response.status) && attempt < UPLOAD_RETRY_DELAYS_MS.length) {
      await delay(UPLOAD_RETRY_DELAYS_MS[attempt])
      continue
    }
    throwIfUnauthorized(response.status, 'Запись index.json')
    throw new ProcessingError(
      ERR_NETWORK,
      `Не удалось атомарно записать index.json: ${response.statusText}`,
    )
  }
}

const deleteTempFileBestEffort = async ({
  filePath,
  headers,
}: {
  filePath: string
  headers: Record<string, string>
}): Promise<void> => {
  try {
    const searchParams = new URLSearchParams({
      path: toDiskApiPath(filePath),
      permanently: 'true',
    })
    await safeFetch(`${API_BASE_URL}/resources?${searchParams}`, {
      method: 'DELETE',
      headers,
    })
  } catch {
    // Временный файл не мешает работе; ошибку очистки не показываем.
  }
}

export const uploadIndexJson = async ({
  data,
  folderPath,
  headers,
  minIntervalMs = INDEX_WRITE_MIN_INTERVAL_MS,
  maxBytes = MAX_INDEX_JSON_BYTES,
}: {
  data: NmapIndex
  folderPath: string
  headers: Record<string, string>
  minIntervalMs?: number
  maxBytes?: number
}): Promise<void> => {
  const filePath = `${folderPath}/index.json`
  const jsonData = JSON.stringify(data, null, 2)
  const encodedBody = new TextEncoder().encode(jsonData)
  if (encodedBody.byteLength > maxBytes) {
    throw new ProcessingError(
      'ERR_INDEX_TOO_LARGE',
      `index.json слишком большой для записи: ${encodedBody.byteLength} байт`,
    )
  }

  await runIndexWriteExclusive(async () => {
    const checkDiskPath = toDiskApiPath(filePath)
    const checkParams = new URLSearchParams({ path: checkDiskPath })
    const checkRes = await safeFetch(`${API_BASE_URL}?${checkParams}`, { headers })
    if (checkRes.ok) {
      const checkData = (await checkRes.json()) as { type?: string }
      if (checkData.type === 'dir') {
        throw new ProcessingError(ERR_NETWORK, `Конфликт: ${filePath} на Диске является папкой`)
      }
    }

    const tempPath = `${folderPath}/.index-${crypto.randomUUID()}.json.tmp`
    try {
      await uploadFileBytes({ filePath: tempPath, headers, body: encodedBody })
      await moveIndexFile({ from: tempPath, to: filePath, headers })
    } catch (error: unknown) {
      await deleteTempFileBestEffort({ filePath: tempPath, headers })
      throw error
    }
  }, minIntervalMs)
}
