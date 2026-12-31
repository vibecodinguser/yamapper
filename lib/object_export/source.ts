import type { Geometry, Position } from 'geojson'
import {
  BatchHttpError,
  type BatchResult,
  type BatchTransport,
  CsrfTokenRejectedError,
  createFetchTransport,
  getGeoObjectCall,
  isMissingObjectError,
  RateLimitedError,
} from '@/lib/nmaps_batch'
import { getCsrfToken, onCsrfTokenAvailable } from '@/lib/object_tracker/csrf_token'

export type ExportGeometryFeature = {
  name: string | null
  categoryId: string | null
  geometry: Geometry
}

export type ExportObjectData = {
  id: string
  title: string | null
  features: ExportGeometryFeature[]
}

export type ObjectLoadErrorCode =
  | 'NOT_FOUND'
  | 'NO_GEOMETRY'
  | 'NO_TOKEN'
  | 'CSRF_REJECTED'
  | 'HTTP_ERROR'
  | 'NETWORK'
  | 'FAILED'

export type ObjectLoadResult =
  | { ok: true; object: ExportObjectData }
  | { ok: false; code: ObjectLoadErrorCode; message?: string }

export type LoadExportObjectDeps = {
  getToken?: () => string
  waitForToken?: () => Promise<string>
  transport?: BatchTransport
  fetchFn?: typeof fetch
}

const TOKEN_WAIT_TIMEOUT_MS = 2500
const TEMPLATE_PLACEHOLDER_PATTERN = /\{\{[^{}]*\}\}/g
// Сервер отвечает BAD_REQUEST на batch длиннее 10 вызовов.
const HYDRATE_BATCH_SIZE = 10
const MAX_HYDRATE_ROUNDS = 4

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const isPosition = (value: unknown): value is Position =>
  Array.isArray(value) && value.length >= 2 && isFiniteNumber(value[0]) && isFiniteNumber(value[1])

const isPositionList = (value: unknown): value is Position[] =>
  Array.isArray(value) && value.length > 0 && value.every(isPosition)

const isLineList = (value: unknown): value is Position[][] =>
  Array.isArray(value) && value.length > 0 && value.every(isPositionList)

const isPolygonList = (value: unknown): value is Position[][][] =>
  Array.isArray(value) && value.length > 0 && value.every(isLineList)

const isGeometry = (value: unknown): value is Geometry => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  switch (record.type) {
    case 'Point':
      return isPosition(record.coordinates)
    case 'MultiPoint':
    case 'LineString':
      return isPositionList(record.coordinates)
    case 'MultiLineString':
    case 'Polygon':
      return isLineList(record.coordinates)
    case 'MultiPolygon':
      return isPolygonList(record.coordinates)
    case 'GeometryCollection':
      return (
        Array.isArray(record.geometries) &&
        record.geometries.length > 0 &&
        record.geometries.every(isGeometry)
      )
    default:
      return false
  }
}

const readTitle = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const title = value
    .replace(TEMPLATE_PLACEHOLDER_PATTERN, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return title || null
}

const readCategoryId = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const categoryId = value.trim()
  return categoryId || null
}

const isGeoObjectRecord = (record: Record<string, unknown>): boolean =>
  isGeometry(record.geometry) || typeof record.id === 'string' || typeof record.uuid === 'string'

const collectSlaveNodes = (
  value: unknown,
  output: Record<string, unknown>[],
  visited = new Set<object>(),
): void => {
  if (Array.isArray(value)) {
    for (const item of value) collectSlaveNodes(item, output, visited)
    return
  }
  if (!value || typeof value !== 'object') return
  if (visited.has(value)) return
  visited.add(value)

  const record = value as Record<string, unknown>
  if (isGeoObjectRecord(record)) {
    output.push(record)
    // У geoObject есть свои метаданные (masters, recentCommit, firstCommit):
    // у них тоже бывает поле id, но это не вложенные части объекта. Идти
    // можно только по собственным slaves.
    if (record.slaves !== undefined) collectSlaveNodes(record.slaves, output, visited)
    return
  }
  for (const [key, nested] of Object.entries(record)) {
    if (key === 'geometry' || key === 'attrs') continue
    collectSlaveNodes(nested, output, visited)
  }
}

const isStubNode = (node: Record<string, unknown>): boolean =>
  typeof node.id === 'string' &&
  node.id.trim() !== '' &&
  !isGeometry(node.geometry) &&
  node.slaves === undefined

const collectStubNodes = (root: Record<string, unknown>): Record<string, unknown>[] => {
  if (root.slaves === undefined) return []
  const nodes: Record<string, unknown>[] = []
  collectSlaveNodes(root.slaves, nodes)
  return nodes.filter(isStubNode)
}

/** Внутренний контур объекта: в НЯК это отдельная часть с флагом `*:is_interior`. */
const isInteriorNode = (node: Record<string, unknown>): boolean => {
  const attrs = node.attrs
  if (!attrs || typeof attrs !== 'object') return false
  return Object.entries(attrs as Record<string, unknown>).some(
    ([key, value]) => key.endsWith(':is_interior') && value === true,
  )
}

/**
 * Догружает ссылки на составные части объекта.
 *
 * У крупных объектов `slaves.part.geoObjects` приходят краткими ссылками
 * `{ id, categoryId, title }` без геометрии: сама геометрия лежит в отдельном
 * объекте-части, который запрашивается тем же `editor/getGeoObject`.
 */
const hydrateStubNodes = async (
  root: Record<string, unknown>,
  transport: BatchTransport,
  token: string,
): Promise<void> => {
  const fetchedIds = new Set<string>(typeof root.id === 'string' ? [root.id.trim()] : [])

  for (let round = 0; round < MAX_HYDRATE_ROUNDS; round += 1) {
    const stubs = collectStubNodes(root).filter((node) => {
      const id = (node.id as string).trim()
      return !fetchedIds.has(id)
    })
    if (stubs.length === 0) return

    const byId = new Map<string, Record<string, unknown>[]>()
    for (const stub of stubs) {
      const id = (stub.id as string).trim()
      const list = byId.get(id)
      if (list) list.push(stub)
      else byId.set(id, [stub])
    }

    const ids = [...byId.keys()]
    for (let offset = 0; offset < ids.length; offset += HYDRATE_BATCH_SIZE) {
      const chunk = ids.slice(offset, offset + HYDRATE_BATCH_SIZE)
      const results = await transport(chunk.map(getGeoObjectCall), token)
      results.forEach((result, index) => {
        const id = chunk[index]
        if (!id) return
        fetchedIds.add(id)
        if (result.error) return
        const payload = result.data as { geoObject?: unknown } | undefined
        const fetched = payload?.geoObject
        if (!fetched || typeof fetched !== 'object') return
        for (const stub of byId.get(id) ?? []) {
          for (const key of Object.keys(stub)) delete stub[key]
          Object.assign(stub, fetched)
        }
      })
    }
  }
}

const getFeatureKey = (node: Record<string, unknown>, geometry: Geometry): string => {
  const id =
    typeof node.id === 'string'
      ? node.id.trim()
      : typeof node.uuid === 'string'
        ? node.uuid.trim()
        : ''
  return id ? `id:${id}` : `geometry:${JSON.stringify(geometry)}`
}

const collectFeatures = (
  root: Record<string, unknown>,
  fallbackTitle: string | null,
): ExportGeometryFeature[] => {
  const features: ExportGeometryFeature[] = []
  const seenNodes = new Set<object>()
  const seenFeatures = new Set<string>()

  const visit = (
    node: Record<string, unknown>,
    inheritedTitle: string | null,
    inheritedCategoryId: string | null,
    inheritedInterior: boolean,
  ): void => {
    if (seenNodes.has(node)) return
    seenNodes.add(node)

    const title = readTitle(node.title) ?? inheritedTitle
    const categoryId = readCategoryId(node.categoryId) ?? inheritedCategoryId
    const interior = inheritedInterior || isInteriorNode(node)
    const geometry = isGeometry(node.geometry) ? node.geometry : null
    if (geometry) {
      const key = getFeatureKey(node, geometry)
      if (!seenFeatures.has(key)) {
        seenFeatures.add(key)
        // Внутренние контуры выгружаются без названия: имя нужно только
        // основному объекту (точке центра) и внешним контурам.
        features.push({ name: interior ? null : title, categoryId, geometry })
      }
    }

    if (node.slaves === undefined) return
    const slaves: Record<string, unknown>[] = []
    collectSlaveNodes(node.slaves, slaves)
    for (const slave of slaves) visit(slave, title, categoryId, interior)
  }

  visit(root, fallbackTitle, null, false)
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

const getResultErrorCode = (result: BatchResult | undefined): ObjectLoadErrorCode =>
  isMissingObjectError(result?.error?.type) ? 'NOT_FOUND' : 'FAILED'

const toTransportError = (error: unknown): ObjectLoadResult => {
  if (error instanceof CsrfTokenRejectedError) {
    return { ok: false, code: 'CSRF_REJECTED', message: error.message }
  }
  if (error instanceof RateLimitedError || error instanceof BatchHttpError) {
    return { ok: false, code: 'HTTP_ERROR', message: error.message }
  }
  return {
    ok: false,
    code: 'NETWORK',
    message: error instanceof Error ? error.message : String(error),
  }
}

/**
 * Загружает выбранный объект редактора по его id.
 *
 * Запрос идёт штатным batch-вызовом страницы (`editor/getGeoObject`) с её
 * cookies и CSRF-токеном. Геометрия собирается из самого объекта и всех
 * вложенных частей; дубли из `slaves.diff` и битые координаты отбрасываются.
 */
export const loadExportObject = async ({
  objectId,
  title,
  deps = {},
}: {
  objectId: string
  title?: string | null
  deps?: LoadExportObjectDeps
}): Promise<ObjectLoadResult> => {
  const id = objectId.trim()
  if (!id) return { ok: false, code: 'NOT_FOUND' }

  const getToken = deps.getToken ?? getCsrfToken
  const token = deps.getToken ? getToken() : await (deps.waitForToken ?? waitForCsrfToken)()
  if (!token) {
    return { ok: false, code: 'NO_TOKEN', message: 'CSRF token is not available' }
  }

  const transport = deps.transport ?? createFetchTransport(deps.fetchFn ?? fetch)
  let results: BatchResult[]
  try {
    results = await transport([getGeoObjectCall(id)], token)
  } catch (error: unknown) {
    return toTransportError(error)
  }

  const result = results[0]
  if (result?.error) {
    return {
      ok: false,
      code: getResultErrorCode(result),
      message: result.error.message ?? result.error.type,
    }
  }

  const payload = result?.data as { geoObject?: unknown } | undefined
  const rawGeoObject = payload?.geoObject
  if (!rawGeoObject || typeof rawGeoObject !== 'object') {
    return { ok: false, code: 'NOT_FOUND' }
  }

  const geoObject = rawGeoObject as Record<string, unknown>
  try {
    await hydrateStubNodes(geoObject, transport, token)
  } catch (error: unknown) {
    return toTransportError(error)
  }

  const fallbackTitle = readTitle(title)
  const features = collectFeatures(geoObject, fallbackTitle)
  if (features.length === 0) {
    return { ok: false, code: 'NO_GEOMETRY', message: 'Object has no valid geometry' }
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
