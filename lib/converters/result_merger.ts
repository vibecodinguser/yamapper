import type { Geometry } from 'geojson'
import type { CrsSelection } from '@/lib/crs'
import { addFeatureToOutput, extractPathsWithMeta } from '@/lib/geometry'
import type { ProcessResult } from '@/lib/nmap_index'
import { createNmapOutputTemplate } from '@/lib/nmap_index'

export type ConverterInput = {
  buffer: ArrayBuffer
  fileDesc: string
  crs?: CrsSelection
}

export const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}

const appendUniqueMetadata = (metadata: string[], items: string[]): void => {
  for (const item of items) {
    if (!metadata.includes(item)) {
      metadata.push(item)
    }
  }
}

const mergeIgnoredAttributes = (merged: ProcessResult, part: ProcessResult): void => {
  if (!part.ignoredAttributes) return
  if (!merged.ignoredAttributes) {
    merged.ignoredAttributes = {}
  }
  const target = merged.ignoredAttributes
  for (const [key, count] of Object.entries(part.ignoredAttributes)) {
    target[key] = (target[key] ?? 0) + count
  }
}

export const mergePartIntoResult = (merged: ProcessResult, part: ProcessResult): void => {
  merged.paths = { ...merged.paths, ...part.paths }
  merged.points = { ...merged.points, ...part.points }
  appendUniqueMetadata(merged.metadata, part.metadata)
  mergeIgnoredAttributes(merged, part)
  if (part.geometryIssues && Object.keys(part.geometryIssues).length > 0) {
    merged.geometryIssues = { ...merged.geometryIssues, ...part.geometryIssues }
  }
}

export const mergeProcessResults = (parts: ProcessResult[]): ProcessResult => {
  const merged: ProcessResult = { ...createNmapOutputTemplate(), metadata: [] }
  for (const part of parts) {
    mergePartIntoResult(merged, part)
  }
  return merged
}

export const addWktGeometryToOutput = (
  output: ProcessResult,
  geom: Geometry,
  fileDesc: string,
): void => {
  const entries = extractPathsWithMeta(geom)
  addFeatureToOutput({
    output,
    geom,
    featurePaths: entries.map((entry) => entry.coords),
    pathIssues: entries.map((entry) => entry.issues),
    description: fileDesc,
  })
}
