import type { Geometry } from 'geojson'
import {
  type BatchResult,
  type BatchTransport,
  createFetchTransport,
  getGeoObjectCall,
  isMissingObjectError,
} from '@/lib/object_tracker/batch_api'
import { getCsrfToken, onCsrfTokenAvailable } from '@/lib/object_tracker/csrf_token'

export type ExportGeometryFeature = {
  name: string | null
  geometry: Geometry
}

export type NotebookExportObjectData = {
  id: string
  title: string | null
  features: ExportGeometryFeature[]
}

export type NotebookObjectLoadErrorCode = 'NOT_FOUND' | 'FAILED'

export type NotebookObjectLoadResult =
  | { ok: true; object: NotebookExportObjectData }
  | { ok: false; code: NotebookObjectLoadErrorCode; message?: string }

export type LoadNotebookExportObjectDeps = {
  getToken?: () => string
  waitForToken?: () => Promise<string>
  transport?: BatchTransport
  fetchFn?: typeof fetch
}

const TOKEN_WAIT_TIMEOUT_MS = 2500
const CATEGORY_TITLE_PATTERN = /^\{\{categories:([a-z0-9_-]+)\}\}$/i

const GEOMETRY_TYPES = new Set([
  'Point',
  'MultiPoint',
  'LineString',
  'MultiLineString',
  'Polygon',
  'MultiPolygon',
  'GeometryCollection',
])

const isGeometry = (value: unknown): value is Geometry => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  if (typeof record.type !== 'string' || !GEOMETRY_TYPES.has(record.type)) return false
  if (record.type === 'GeometryCollection') return Array.isArray(record.geometries)
  return Array.isArray(record.coordinates)
}

const readTitle = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const title = value.trim()
  if (!title || CATEGORY_TITLE_PATTERN.test(title)) return null
  return title
}

const collectSlaveNodes = (value: unknown, output: Record<string, unknown>[]): void => {
  if (Array.isArray(value)) {
    for (const item of value) collectSlaveNodes(item, output)
    return
  }
  if (!value || typeof value !== 'object') return
  const record = value as Record<string, unknown>
  if (isGeometry(record.geometry) || typeof record.id === 'string') {
    output.push(record)
    return
  }
  for (const nested of Object.values(record)) {
    collectSlaveNodes(nested, output)
  }
}

const collectFeatures = (
  root: Record<string, unknown>,
  fallbackTitle: string | null,
): ExportGeometryFeature[] => {
  const features: ExportGeometryFeature[] = []
  const seen = new Set<object>()

  const visit = (node: Record<string, unknown>, inheritedTitle: string | null): void => {
    if (seen.has(node)) return
    seen.add(node)

    const title = readTitle(node.title) ?? inheritedTitle
    const geometry = isGeometry(node.geometry) ? node.geometry : null
    if (geometry) {
      features.push({ name: title, geometry })
    }

    if (node.slaves === undefined) return
    const slaves: Record<string, unknown>[] = []
    collectSlaveNodes(node.slaves, slaves)
    for (const slave of slaves) visit(slave, title)
  }

  visit(root, fallbackTitle)
  return features
}

const waitForCsrfToken = (): Promise<string> => {
  const current = getCsrfToken()
  if (current) return Promise.resolve(current)

  return new Promise((resolve) => {
    let settled = false
    let off: (() => void) | null = null
    const finish = (token: string): void => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      off?.()
      resolve(token)
    }
    const timer = window.setTimeout(() => finish(getCsrfToken()), TOKEN_WAIT_TIMEOUT_MS)
    off = onCsrfTokenAvailable((token) => finish(token))
  })
}

const getResultErrorCode = (result: BatchResult | undefined): NotebookObjectLoadErrorCode =>
  isMissingObjectError(result?.error?.type) ? 'NOT_FOUND' : 'FAILED'

/**
 * Загружает выбранный объект редактора по его id.
 *
 * Запрос идёт штатным batch-вызовом страницы (`editor/getGeoObject`) с её
 * cookies и CSRF-токеном, поэтому запись Блокнота, дата и Яндекс.Диск не
 * нужны. Геометрия собирается из самого объекта и всех вложенных частей.
 */
export const loadNotebookExportObject = async ({
  objectId,
  title,
  deps = {},
}: {
  objectId: string
  title?: string | null
  deps?: LoadNotebookExportObjectDeps
}): Promise<NotebookObjectLoadResult> => {
  const id = objectId.trim()
  if (!id) return { ok: false, code: 'NOT_FOUND' }

  const getToken = deps.getToken ?? getCsrfToken
  const token = deps.getToken ? getToken() : await (deps.waitForToken ?? waitForCsrfToken)()
  if (!token) return { ok: false, code: 'FAILED' }

  const transport = deps.transport ?? createFetchTransport(deps.fetchFn ?? fetch)
  let results: BatchResult[]
  try {
    results = await transport([getGeoObjectCall(id)], token)
  } catch (error: unknown) {
    return {
      ok: false,
      code: 'FAILED',
      message: error instanceof Error ? error.message : String(error),
    }
  }

  const result = results[0]
  if (result?.error) {
    return { ok: false, code: getResultErrorCode(result) }
  }

  const payload = result?.data as { geoObject?: unknown } | undefined
  const rawGeoObject = payload?.geoObject
  if (!rawGeoObject || typeof rawGeoObject !== 'object') {
    return { ok: false, code: 'NOT_FOUND' }
  }

  const geoObject = rawGeoObject as Record<string, unknown>
  const fallbackTitle = readTitle(title)
  const features = collectFeatures(geoObject, fallbackTitle)
  if (features.length === 0) {
    return { ok: false, code: 'NOT_FOUND' }
  }

  return {
    ok: true,
    object: {
      id,
      title: readTitle(geoObject.title) ?? fallbackTitle,
      features,
    },
  }
}
