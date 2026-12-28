import { ERR_NETWORK, ProcessingError } from '@/lib/errors'
import { getHeaders, safeFetch, throwIfUnauthorized } from './auth'
import { API_BASE_URL } from './constants'
import { fromDiskApiPath, toDiskApiPath } from './disk_path_utils'

/**
 * Операции над ресурсами Яндекс.Диска, которых нет в адаптерах файлов и папок:
 * проверка существования произвольного пути, перенос каталога, список папки
 * и удаление файла.
 *
 * Перенос нужен миграции заметок: папка со всеми шардами и иконками
 * переезжает одним запросом, без перечисления и повторной загрузки файлов.
 * Список и удаление нужны ротации резервных копий `index.json`.
 */

export type DiskFolderItem = {
  name: string
  /** Логический путь без `disk:/` и ведущего слэша. */
  path: string
  type: string
  created?: string
  modified?: string
}

const DISK_LIST_PAGE_SIZE = 100

type DiskListResponse = {
  _embedded?: {
    items?: Array<{
      name?: string
      path?: string
      type?: string
      created?: string
      modified?: string
    }>
    total?: number
  }
}

/** Проверяет, существует ли ресурс по логическому пути. */
export const diskResourceExists = async ({
  logicalPath,
  token,
}: {
  logicalPath: string
  token: string
}): Promise<boolean> => {
  const searchParams = new URLSearchParams({ path: toDiskApiPath(logicalPath) })
  const response = await safeFetch(`${API_BASE_URL}?${searchParams}`, {
    headers: getHeaders(token),
  })

  if (response.status === 404) {
    return false
  }
  throwIfUnauthorized(response.status, 'Проверка ресурса на Диске')
  if (!response.ok) {
    throw new Error(`Не удалось проверить ${logicalPath}: ${response.statusText}`)
  }

  return true
}

/** Переносит ресурс (файл или папку целиком) на новое место. */
export const moveDiskResource = async ({
  from,
  to,
  token,
  overwrite = false,
}: {
  from: string
  to: string
  token: string
  overwrite?: boolean
}): Promise<void> => {
  const searchParams = new URLSearchParams({
    from: toDiskApiPath(from),
    path: toDiskApiPath(to),
    overwrite: String(overwrite),
  })

  const response = await safeFetch(`${API_BASE_URL}/move?${searchParams}`, {
    method: 'POST',
    headers: getHeaders(token),
  })

  throwIfUnauthorized(response.status, 'Перенос ресурса на Диске')
  if (!response.ok) {
    throw new Error(`Не удалось перенести ${from} в ${to}: ${response.statusText}`)
  }
}

const normalizeLogicalPath = (value: string): string =>
  fromDiskApiPath(value).replace(/^\/+|\/+$/g, '')

/** Возвращает все элементы папки, обходя страницы API. */
export const listDiskFolder = async ({
  logicalPath,
  token,
}: {
  logicalPath: string
  token: string
}): Promise<DiskFolderItem[]> => {
  const headers = getHeaders(token)
  const folderPath = normalizeLogicalPath(logicalPath)
  const items: DiskFolderItem[] = []
  let offset = 0

  for (;;) {
    const searchParams = new URLSearchParams({
      path: toDiskApiPath(logicalPath),
      limit: String(DISK_LIST_PAGE_SIZE),
      offset: String(offset),
      fields:
        '_embedded.items.name,_embedded.items.path,_embedded.items.type,_embedded.items.created,_embedded.items.modified,_embedded.total',
    })
    const response = await safeFetch(`${API_BASE_URL}?${searchParams}`, { headers })

    if (response.status === 404) return items
    throwIfUnauthorized(response.status, 'Список файлов на Диске')
    if (!response.ok) {
      throw new ProcessingError(
        ERR_NETWORK,
        `Не удалось получить список ${logicalPath}: ${response.statusText}`,
      )
    }

    let data: DiskListResponse
    try {
      data = (await response.json()) as DiskListResponse
    } catch {
      throw new ProcessingError(ERR_NETWORK, 'Некорректный ответ Яндекс.Диска при чтении папки')
    }

    const page = data._embedded?.items ?? []
    for (const item of page) {
      if (!item || typeof item.name !== 'string' || typeof item.type !== 'string') continue
      const path = item.path ? normalizeLogicalPath(item.path) : `${folderPath}/${item.name}`
      items.push({
        name: item.name,
        path,
        type: item.type,
        created: item.created,
        modified: item.modified,
      })
    }

    offset += page.length
    const total = data._embedded?.total ?? offset
    if (page.length === 0 || offset >= total) break
  }

  return items
}

/** Удаляет файл или папку. `false` — ресурса уже нет (404). */
export const deleteDiskResource = async ({
  logicalPath,
  token,
}: {
  logicalPath: string
  token: string
}): Promise<boolean> => {
  const searchParams = new URLSearchParams({
    path: toDiskApiPath(logicalPath),
    permanently: 'true',
  })
  const response = await safeFetch(`${API_BASE_URL}?${searchParams}`, {
    method: 'DELETE',
    headers: getHeaders(token),
  })

  if (response.status === 404) return false
  throwIfUnauthorized(response.status, 'Удаление ресурса на Диске')
  if (!response.ok) {
    throw new ProcessingError(
      ERR_NETWORK,
      `Не удалось удалить ${logicalPath}: ${response.statusText}`,
    )
  }
  return true
}
