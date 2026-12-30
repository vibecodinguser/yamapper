import type { BatchCall, BatchResult } from '@/lib/nmaps_batch'
import { normalizeCommits } from './commit_normalizer'
import type { ObjectHistoryPage } from './types'

export {
  BATCH_ENDPOINT,
  type BatchCall,
  type BatchError,
  BatchHttpError,
  type BatchResult,
  type BatchTransport,
  CsrfTokenRejectedError,
  createFetchTransport,
  getGeoObjectCall,
  isMissingObjectError,
  parseBatchResponse,
  parseRetryAfter,
  RateLimitedError,
} from '@/lib/nmaps_batch'

const BASE_PARAMS = { token: '', branch: '0' } as const

/** Вызов истории объекта. Первая страница — последние 20 коммитов. */
export const getObjectCommitsCall = (objectId: string, page = 1): BatchCall => ({
  method: 'editor/getGeoObjectCommits',
  params: {
    id: objectId,
    primaryOnly: false,
    withAssessmentGrades: false,
    page,
    ...BASE_PARAMS,
  },
})

/** Достаёт страницу истории из результата вызова. */
export const parseCommitsResult = (
  result: BatchResult | undefined,
  objectId: string,
): ObjectHistoryPage => {
  const payload = result?.data as
    | { commits?: unknown; pager?: { totalCount?: unknown; page?: unknown; perPage?: unknown } }
    | undefined

  const commits = normalizeCommits(payload?.commits, objectId)
  const totalCount =
    typeof payload?.pager?.totalCount === 'number' ? payload.pager.totalCount : commits.length
  const page = typeof payload?.pager?.page === 'number' ? payload.pager.page : 1
  const perPage =
    typeof payload?.pager?.perPage === 'number' ? payload.pager.perPage : commits.length

  return { commits, totalCount, page, perPage }
}

interface GeoObjectInfo {
  exists: boolean
  errorType?: string
  title: string | null
  categoryId: string | null
  revisionId: string | null
}

const CATEGORY_TITLE_PATTERN = /^\{\{categories:([a-z0-9_-]+)\}\}$/i

/**
 * Достаёт сведения об объекте.
 *
 * `title` может быть шаблоном `{{categories:ad_jc}}`: такой объект показываем
 * по id, пока не найдём человекочитаемое имя категории.
 */
export const parseGeoObjectResult = (result: BatchResult | undefined): GeoObjectInfo => {
  if (result?.error) {
    return {
      exists: false,
      errorType: result.error.type,
      title: null,
      categoryId: null,
      revisionId: null,
    }
  }

  const payload = result?.data as
    | {
        geoObject?: {
          title?: unknown
          categoryId?: unknown
          revisionId?: unknown
        }
      }
    | undefined

  const geoObject = payload?.geoObject
  if (!geoObject) {
    return { exists: false, errorType: 'EMPTY', title: null, categoryId: null, revisionId: null }
  }

  const rawTitle = typeof geoObject.title === 'string' ? geoObject.title : ''
  const isTemplate = CATEGORY_TITLE_PATTERN.test(rawTitle)

  return {
    exists: true,
    title: isTemplate ? null : rawTitle,
    categoryId: typeof geoObject.categoryId === 'string' ? geoObject.categoryId : null,
    revisionId: typeof geoObject.revisionId === 'string' ? geoObject.revisionId : null,
  }
}
