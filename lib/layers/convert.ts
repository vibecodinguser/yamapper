/**
 * Конвертация файла во временный локальный слой.
 *
 * Использует общий пайплайн конвертации и Web Worker для тяжёлых файлов, но
 * без разбиения геометрии по лимиту Блокнота: слой показывает исходные
 * объекты как есть и никуда не загружается.
 */

import { isClosedPath } from '@/lib/geometry_validation'
import { convertGeoFile } from '@/lib/upload_conversion'
import { estimateGeometryBytes } from './geometry_store'
import {
  type LayerGeometry,
  type LayerPath,
  type LayerPoint,
  LOCAL_LAYER_MAX_BYTES,
  layerNameFromFileName,
} from './model'

export type ConvertLayerFileErrorCode = 'TOO_LARGE' | 'EMPTY' | 'CONVERT_ERROR'

export type ConvertLayerFileResult =
  | {
      ok: true
      geometry: LayerGeometry
      featureCount: number
      byteSize: number
      suggestedName: string
    }
  | {
      ok: false
      code: ConvertLayerFileErrorCode
      message: string
    }

export type ConvertLayerFileOptions = {
  signal?: AbortSignal
  maxBytes?: number
}

const isCoordinate = (value: unknown): value is [number, number] =>
  Array.isArray(value) &&
  value.length >= 2 &&
  typeof value[0] === 'number' &&
  typeof value[1] === 'number' &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1])

const normalizePath = (coords: unknown): number[][] | null => {
  if (!Array.isArray(coords)) return null
  const normalized: number[][] = []
  for (const point of coords) {
    if (!isCoordinate(point)) continue
    normalized.push([point[0], point[1]])
  }
  if (normalized.length < 2) return null
  return normalized
}

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'AbortError' || error.message === 'Aborted')

/**
 * Конвертирует выбранный файл в геометрию слоя.
 * Отмена пробрасывается исключением `AbortError`, остальные ошибки — результатом.
 */
export const convertFileToLayerGeometry = async (
  file: File,
  { signal, maxBytes = LOCAL_LAYER_MAX_BYTES }: ConvertLayerFileOptions = {},
): Promise<ConvertLayerFileResult> => {
  if (file.size > maxBytes) {
    return { ok: false, code: 'TOO_LARGE', message: 'Файл слишком большой для слоя' }
  }
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }

  let result: Awaited<ReturnType<typeof convertGeoFile>>
  try {
    result = await convertGeoFile({ file, signal, prepareForUpload: false })
  } catch (error: unknown) {
    if (signal?.aborted || isAbortError(error)) throw error
    return {
      ok: false,
      code: 'CONVERT_ERROR',
      message: error instanceof Error ? error.message : String(error),
    }
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }
  if (!result.ok) {
    return {
      ok: false,
      code: 'CONVERT_ERROR',
      message: result.error.message,
    }
  }

  const points: LayerPoint[] = []
  for (const [id, point] of Object.entries(result.value.points ?? {})) {
    if (!point || !isCoordinate(point.coords)) continue
    points.push({
      id,
      coords: [point.coords[0], point.coords[1]],
      name: typeof point.desc === 'string' && point.desc.trim() ? point.desc.trim() : undefined,
    })
  }

  const paths: LayerPath[] = []
  for (const [id, coords] of Object.entries(result.value.paths ?? {})) {
    const normalized = normalizePath(coords)
    if (!normalized) continue
    paths.push({
      id,
      coords: normalized,
      closed: isClosedPath(normalized),
    })
  }

  const featureCount = points.length + paths.length
  if (featureCount === 0) {
    return {
      ok: false,
      code: 'EMPTY',
      message: 'В файле нет геометрии для слоя',
    }
  }

  const geometry: LayerGeometry = { points, paths }
  return {
    ok: true,
    geometry,
    featureCount,
    byteSize: estimateGeometryBytes(geometry),
    suggestedName: layerNameFromFileName(file.name),
  }
}
