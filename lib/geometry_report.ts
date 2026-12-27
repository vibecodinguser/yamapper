import type { TranslateFn } from '@/lib/i18n'
import type { MessageKey } from '@/lib/i18n/types'
import { MAX_POINTS_LIMIT } from '@/lib/point_counter/core'
import type {
  GeometryIssue,
  GeometryIssueCode,
  GeometryValidationObject,
  GeometryValidationReport,
} from './geometry_validation'

const ISSUE_KEY: Record<GeometryIssueCode, MessageKey> = {
  UNCLOSED_RING: 'upload.geometryIssueUnclosedRing',
  ZERO_LENGTH_SEGMENT: 'upload.geometryIssueZeroLengthSegment',
  DUPLICATE_VERTEX: 'upload.geometryIssueDuplicateVertex',
  COLLINEAR_VERTEX: 'upload.geometryIssueCollinearVertex',
  SELF_INTERSECTION: 'upload.geometryIssueSelfIntersection',
  SHORT_SEGMENT: 'upload.geometryIssueShortSegment',
  OVER_LIMIT: 'upload.geometryIssueOverLimit',
  CANNOT_SPLIT: 'upload.geometryIssueCannotSplit',
}

/** Название замечания валидатора для интерфейса и текстового отчёта. */
export const formatGeometryIssue = (issue: GeometryIssue, t: TranslateFn): string => {
  const label = t(ISSUE_KEY[issue.code], { limit: MAX_POINTS_LIMIT })
  return issue.count > 1 ? t('upload.geometryIssueRepeated', { label, count: issue.count }) : label
}

export const formatGeometryIssues = (issues: readonly GeometryIssue[], t: TranslateFn): string =>
  issues.map((issue) => formatGeometryIssue(issue, t)).join(', ')

/** Строка объекта с точным числом вершин, разбиением и замечаниями. */
export const formatGeometryObjectLine = (
  object: GeometryValidationObject,
  t: TranslateFn,
): string => {
  const parts = [
    t('upload.geometryObjectLine', { name: object.label, vertices: object.vertexCount }),
  ]
  if (object.issues.length > 0) {
    parts.push(
      t('upload.geometryObjectIssueSummary', {
        issues: formatGeometryIssues(object.issues, t),
      }),
    )
  }
  if (object.split) {
    parts.push(
      t('upload.geometryObjectSplitSummary', {
        parts: object.split.partCount,
        sizes: object.split.partVertexCounts.join(', '),
      }),
    )
  }
  if (object.blocked) {
    parts.push(t('upload.geometryObjectBlockedSummary'))
  }
  return parts.join('; ')
}

/** Текст отчёта для копирования и выгрузки в файл. */
export const buildGeometryReportText = (
  report: GeometryValidationReport,
  fileName: string,
  t: TranslateFn,
): string => {
  const lines = [
    t('upload.geometryReportFile', { file: fileName }),
    t('upload.geometryReportTitle'),
    t('upload.geometryReportSummary', {
      objects: report.objects.length,
      before: report.vertexCountBefore,
      after: report.vertexCountAfter,
    }),
    t('upload.previewOverLimitFile', {
      limit: MAX_POINTS_LIMIT,
      count: report.overLimitObjectCount,
    }),
    t('upload.geometryReportIssues', { count: report.issueObjectCount }),
    t('upload.geometryReportSplit', { count: report.splitObjectCount }),
    t('upload.geometryReportBlocked', { count: report.blockedObjectCount }),
    '',
    t('upload.geometryReportObjects'),
  ]
  for (const object of report.objects) {
    lines.push(`- ${formatGeometryObjectLine(object, t)}`)
  }
  return `${lines.join('\n')}\n`
}
