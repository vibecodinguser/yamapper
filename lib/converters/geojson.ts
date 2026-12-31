import type { Feature, FeatureCollection, Geometry } from 'geojson'
import {
  collectIgnoredAttributeKeys,
  extractFeatureName,
  hasFeatureNameKey,
} from '@/lib/geo_converters/feature_names'
import { addFeatureToOutput, extractPathsWithMeta } from '@/lib/geometry'
import type { ProcessResult } from '@/lib/nmap_index'
import { createNmapOutputTemplate } from '@/lib/nmap_index'

const processGeometry = ({
  output,
  geom,
  description,
  metadata,
  featureName,
  ignoredAttributeKeys,
  includePoints = true,
}: {
  output: ProcessResult
  geom: Geometry | null | undefined
  description: string
  metadata: string[]
  featureName?: string
  ignoredAttributeKeys: string[]
  includePoints?: boolean
}): void => {
  if (geom) {
    const entries = extractPathsWithMeta(geom)
    if (entries.length > 0) {
      if (featureName !== undefined) {
        if (!metadata.includes(featureName)) {
          metadata.push(featureName)
        }
      }

      countIgnoredAttributes(output, ignoredAttributeKeys)

      let descriptionForFeature = description
      if (featureName !== undefined) {
        descriptionForFeature = featureName
      }

      addFeatureToOutput({
        output,
        geom,
        featurePaths: entries.map((entry) => entry.coords),
        pathIssues: entries.map((entry) => entry.issues),
        description: descriptionForFeature,
        includePoints,
      })
    }
  }
}

const isPointGeometry = (geom: Geometry | null | undefined): boolean => {
  if (!geom) return false
  if (geom.type === 'Point' || geom.type === 'MultiPoint') return true
  if (geom.type === 'GeometryCollection') return geom.geometries.some(isPointGeometry)
  return false
}

const countIgnoredAttributes = (output: ProcessResult, keys: string[]): void => {
  if (keys.length === 0) return
  if (!output.ignoredAttributes) {
    output.ignoredAttributes = {}
  }
  const counts = output.ignoredAttributes
  for (const key of keys) {
    counts[key] = (counts[key] ?? 0) + 1
  }
}

const collectPointFeatureNames = (features: readonly Feature[]): Set<string> => {
  const names = new Set<string>()
  for (const feature of features) {
    if (!isPointGeometry(feature.geometry)) continue
    const name = extractFeatureName(feature)
    if (name !== undefined) names.add(name)
  }
  return names
}

const processFeature = ({
  feature,
  fileDesc,
  metadata,
  output,
  pointFeatureNames,
}: {
  feature: Feature
  fileDesc: string
  metadata: string[]
  output: ProcessResult
  pointFeatureNames: ReadonlySet<string>
}): void => {
  const featureName = extractFeatureName(feature)
  // Явно пустое имя (например, у внутренних контуров экспортированного
  // объекта) означает «без названия» — не подставляем имя файла.
  const explicitlyUnnamed = featureName === undefined && hasFeatureNameKey(feature)
  const isPoint = isPointGeometry(feature.geometry)
  // У объекта с точкой центра одноимённые контуры не получают якорных точек:
  // иначе маркеры встают в каждом месте разрыва контура.
  const namedPointOwnsLabel =
    !isPoint && featureName !== undefined && pointFeatureNames.has(featureName)
  processGeometry({
    output,
    geom: feature.geometry,
    description: explicitlyUnnamed ? '' : fileDesc,
    metadata,
    featureName,
    ignoredAttributeKeys: collectIgnoredAttributeKeys(feature.properties),
    // Внутренние контуры без имени не должны появляться точками на карте:
    // оставляем от них только линии. Сами точечные объекты без имени не теряем.
    includePoints: isPoint || (!explicitlyUnnamed && !namedPointOwnsLabel),
  })
}

/** Конвертирует GeoJSON FeatureCollection в формат index.json. */
export const processGeoJsonData = ({
  data,
  fileDesc,
}: {
  data: FeatureCollection | Feature
  fileDesc: string
}): ProcessResult => {
  const output: ProcessResult = {
    ...createNmapOutputTemplate(),
    metadata: [],
    ignoredAttributes: {},
  }

  const features = data.type === 'Feature' ? [data] : data.features
  const pointFeatureNames = collectPointFeatureNames(features)
  for (const feature of features) {
    processFeature({
      feature,
      fileDesc,
      metadata: output.metadata,
      output,
      pointFeatureNames,
    })
  }

  return output
}
