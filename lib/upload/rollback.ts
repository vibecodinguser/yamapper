import type { NmapIndex } from '@/lib/nmap_index'

export const removeBatchObjectsFromIndex = ({
  index,
  objectIds,
}: {
  index: NmapIndex
  objectIds: readonly string[]
}): { index: NmapIndex; removedCount: number } => {
  const ids = new Set(objectIds)
  const paths: Record<string, number[][]> = {}
  const points: NmapIndex['points'] = {}
  let removedCount = 0

  for (const [id, coordinates] of Object.entries(index.paths ?? {})) {
    if (ids.has(id)) {
      removedCount += 1
    } else {
      paths[id] = coordinates
    }
  }
  for (const [id, point] of Object.entries(index.points ?? {})) {
    if (ids.has(id)) {
      if (!(id in (index.paths ?? {}))) removedCount += 1
    } else {
      points[id] = point
    }
  }

  return { index: { paths, points }, removedCount }
}
