import type { NmapPoint } from '@/lib/nmap_index'

/** Точка геометрии в порядке координат НЯК и GeoJSON: `[долгота, широта]`. */
export type Coordinate = [number, number]

/** Одна часть геометрии в буфере: линия, кольцо или точка из одной координаты. */
export type ClipboardPart = {
  coordinates: number[][]
  name?: string | null
}

/**
 * Буфер геометрии в `browser.storage.local`.
 *
 * Идентификаторы объектов и элементов сюда намеренно не попадают: при вставке
 * в другой объект или на другую дату их выдаёт хост или генератор UUID.
 */
export type GeometryClipboard = {
  version: 1
  copiedAt: number
  parts: ClipboardPart[]
}

/** Снимок затронутых объектов для отмены сдвига партии. */
export type IndexObjectsSnapshot = {
  paths: Record<string, number[][]>
  points: Record<string, NmapPoint>
}

export const GEOMETRY_CLIPBOARD_VERSION = 1 as const
export const GEOMETRY_CLIPBOARD_STORAGE_KEY = 'yamapper.geometry_clipboard.v1'

export const isFiniteCoordinate = (value: unknown): value is Coordinate =>
  Array.isArray(value) &&
  value.length >= 2 &&
  typeof value[0] === 'number' &&
  typeof value[1] === 'number' &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1])

export const isCoordinatesPath = (value: unknown): value is number[][] =>
  Array.isArray(value) && value.length > 0 && value.every(isFiniteCoordinate)

const clonePart = (part: ClipboardPart): ClipboardPart => ({
  coordinates: part.coordinates.map((point) => [point[0], point[1]]),
  name: typeof part.name === 'string' && part.name.length > 0 ? part.name : null,
})

/** Проверяет и нормализует запись буфера из хранилища или сообщения. */
export const normalizeGeometryClipboard = (value: unknown): GeometryClipboard | null => {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Record<string, unknown>
  if (candidate.version !== GEOMETRY_CLIPBOARD_VERSION) return null
  if (!Array.isArray(candidate.parts)) return null

  const parts: ClipboardPart[] = []
  for (const rawPart of candidate.parts) {
    if (!rawPart || typeof rawPart !== 'object') continue
    const part = rawPart as Record<string, unknown>
    if (!isCoordinatesPath(part.coordinates)) continue
    parts.push({
      coordinates: part.coordinates.map((point) => [point[0], point[1]]),
      name: typeof part.name === 'string' && part.name.length > 0 ? part.name : null,
    })
  }
  if (parts.length === 0) return null

  const copiedAt =
    typeof candidate.copiedAt === 'number' && Number.isFinite(candidate.copiedAt)
      ? candidate.copiedAt
      : 0
  return {
    version: GEOMETRY_CLIPBOARD_VERSION,
    copiedAt,
    parts,
  }
}

export const cloneClipboard = (clipboard: GeometryClipboard): GeometryClipboard => ({
  version: GEOMETRY_CLIPBOARD_VERSION,
  copiedAt: clipboard.copiedAt,
  parts: clipboard.parts.map(clonePart),
})

/** Вид массовой операции над партией загрузки. */
export type MassOperationKind = 'shift' | 'duplicate' | 'paste'

/** Запись истории массовых операций: одна запись — одна отмена. */
export type MassOperationRecord = {
  operationId: string
  kind: MassOperationKind
  batchId: string
  /** ISO-дата записи Блокнота (`YYYY-MM-DD`) или пустая строка. */
  date: string
  createdAt: number
  affectedCount: number
  /** Путь к снимку для отмены на Яндекс.Диске. */
  backupPath: string
  undoneAt?: number
}

export type MassOperationSummary = {
  operationId: string
  kind: MassOperationKind
  batchId: string
  date: string
  createdAt: number
  affectedCount: number
}

export type MassOperationErrorCode =
  | 'AUTH_REQUIRED'
  | 'PERMISSION_REQUIRED'
  | 'NO_BATCH'
  | 'NO_OBJECTS'
  | 'CLIPBOARD_EMPTY'
  | 'INVALID_SHIFT'
  | 'INDEX_CONFLICT'
  | 'NO_OPERATION'
  | 'FAILED'

export type MassOperationResult =
  | {
      ok: true
      kind: MassOperationKind
      affectedCount: number
      message: string
      operation: MassOperationSummary
    }
  | { ok: false; code: MassOperationErrorCode; message: string }

export type UndoMassOperationResult =
  | {
      ok: true
      affectedCount: number
      message: string
      operation: MassOperationSummary
    }
  | { ok: false; code: MassOperationErrorCode; message: string }
