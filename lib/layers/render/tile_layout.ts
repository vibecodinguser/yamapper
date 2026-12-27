/**
 * Расчёт видимых тайлов для оверлея подложки (Web Mercator).
 *
 * Чистые функции: по центру, зуму и размеру окна карты возвращают позиции
 * тайлов на экране. Поддерживается дробный зум — тайлы масштабируются.
 */

import { lonLatToWorldPixel } from '@/lib/layers/tile_url'

export type TileLayoutView = {
  center: [number, number]
  zoom: number
  width: number
  height: number
  minZoom?: number
  maxZoom?: number
  tileSize?: number
}

export type VisibleTile = {
  z: number
  x: number
  y: number
  left: number
  top: number
  size: number
}

export type TileLayout = {
  tileZoom: number
  scale: number
  tiles: VisibleTile[]
}

const DEFAULT_TILE_SIZE = 256
const MAX_TILES = 64

export const computeTileLayout = (view: TileLayoutView): TileLayout => {
  const { center, zoom, width, height } = view
  const tileSize = view.tileSize ?? DEFAULT_TILE_SIZE
  const empty: TileLayout = { tileZoom: 0, scale: 1, tiles: [] }

  if (!Array.isArray(center) || center.length < 2) return empty
  if (!Number.isFinite(center[0]) || !Number.isFinite(center[1])) return empty
  if (!Number.isFinite(zoom) || !Number.isFinite(width) || !Number.isFinite(height)) return empty
  if (width <= 0 || height <= 0) return empty
  if (zoom < 0 || zoom > 24) return empty
  if (view.minZoom !== undefined && zoom < view.minZoom) return empty
  if (view.maxZoom !== undefined && zoom > view.maxZoom) return empty

  const tileZoom = Math.max(0, Math.min(24, Math.floor(zoom)))
  const scale = 2 ** (zoom - tileZoom)
  const [centerX, centerY] = lonLatToWorldPixel(center, tileZoom, tileSize)
  const halfWidthWorld = width / (2 * scale)
  const halfHeightWorld = height / (2 * scale)

  const minTileX = Math.floor((centerX - halfWidthWorld) / tileSize)
  const maxTileX = Math.floor((centerX + halfWidthWorld) / tileSize)
  const minTileY = Math.floor((centerY - halfHeightWorld) / tileSize)
  const maxTileY = Math.floor((centerY + halfHeightWorld) / tileSize)

  const maxIndex = 2 ** tileZoom - 1
  const tiles: VisibleTile[] = []
  for (let ty = Math.max(0, minTileY); ty <= Math.min(maxIndex, maxTileY); ty += 1) {
    for (let tx = Math.max(0, minTileX); tx <= Math.min(maxIndex, maxTileX); tx += 1) {
      if (tiles.length >= MAX_TILES) break
      tiles.push({
        z: tileZoom,
        x: tx,
        y: ty,
        left: (tx * tileSize - centerX) * scale + width / 2,
        top: (ty * tileSize - centerY) * scale + height / 2,
        size: tileSize * scale,
      })
    }
    if (tiles.length >= MAX_TILES) break
  }

  return { tileZoom, scale, tiles }
}
