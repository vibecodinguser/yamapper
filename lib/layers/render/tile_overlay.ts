/**
 * Тайловый оверлей поверх карты Народной карты.
 *
 * Работает в MAIN-мире. Контейнер живёт в `document.body` с фиксированной
 * позицией по прямоугольнику карты и не перехватывает события
 * (`pointer-events: none`). Тайлы пересчитываются по `boundschange`/`actiontick`
 * и при изменении размера окна; вне экрана картинки удаляются, поэтому набор
 * загруженных тайлов ограничен видимой областью.
 */

import type { TileLayer } from '@/lib/layers/model'
import { buildWmsTileUrl, buildXyzTileUrl, tileMercatorBbox } from '@/lib/layers/tile_url'
import { computeTileLayout, type VisibleTile } from './tile_layout'

export type TileOverlayMapLike = {
  getCenter?: () => [number, number]
  getZoom?: () => number
  container?: { getElement?: () => unknown }
  getElement?: () => unknown
  getYMap?: () => unknown
}

export type TileStatusCallback = (layerId: string, status: 'ok' | 'error') => void
/** Загружает тайл и возвращает data URL (страница блокирует чужие картинки CSP). */
export type TileLoader = (url: string) => Promise<string>

type TileImage = {
  image: HTMLImageElement
  loaded: boolean
  failed: boolean
}

type LayerEntry = {
  element: HTMLDivElement
  layer: TileLayer
  signature: string
  images: Map<string, TileImage>
  status: 'ok' | 'error' | null
}

const LAYER_CLASS = 'nmap-layers-tile-layer'
const TILE_CLASS = 'nmap-layers-tile'

const resolveMapElement = (map: TileOverlayMapLike | null): HTMLElement | null => {
  if (!map) return null
  try {
    const inner = map.getYMap?.()
    const fromInner = (
      inner as { container?: { getElement?: () => unknown } } | null
    )?.container?.getElement?.()
    if (fromInner instanceof HTMLElement) return fromInner
  } catch {
    // Обёртка могла быть уничтожена
  }
  try {
    const fromContainer = map.container?.getElement?.()
    if (fromContainer instanceof HTMLElement) return fromContainer
  } catch {
    // Контейнер мог быть уже уничтожен
  }
  try {
    const direct = map.getElement?.()
    if (direct instanceof HTMLElement) return direct
  } catch {
    // Метод необязательный
  }
  if (typeof document === 'undefined') return null
  const candidates = document.querySelectorAll<HTMLElement>(
    "[class*='ymaps-2'][class*='-map'], [class*='ymaps'][class*='map'], .ymaps-map, .nk-map",
  )
  for (const candidate of candidates) {
    if (candidate instanceof HTMLElement) return candidate
  }
  return null
}

const layerSignature = (layer: TileLayer): string =>
  [
    layer.kind,
    layer.url,
    layer.wmsLayers ?? '',
    layer.wmsVersion ?? '',
    layer.wmsFormat ?? '',
    layer.wmsCrs ?? '',
    layer.minZoom ?? '',
    layer.maxZoom ?? '',
  ].join('|')

const tileUrlFor = (layer: TileLayer, tile: { x: number; y: number; z: number }): string | null => {
  if (layer.kind === 'xyz') {
    return buildXyzTileUrl(layer.url, tile)
  }
  return buildWmsTileUrl(
    {
      url: layer.url,
      layers: layer.wmsLayers ?? '',
      version: layer.wmsVersion ?? '1.1.1',
      format: layer.wmsFormat ?? 'image/png',
      crs: layer.wmsCrs ?? 'EPSG:3857',
    },
    tileMercatorBbox(tile.x, tile.y, tile.z),
  )
}

export class LayersTileOverlay {
  private readonly containers = new Map<string, LayerEntry>()
  private map: TileOverlayMapLike | null = null
  private frame: number | null = null
  private destroyed = false

  constructor(
    private readonly onStatus: TileStatusCallback,
    private readonly loadTile: TileLoader,
  ) {}

  public setMap(map: TileOverlayMapLike | null): void {
    this.map = map
    this.scheduleRefresh()
  }

  public setLayers(layers: readonly { layer: TileLayer; zIndex: number }[]): void {
    const activeIds = new Set<string>()
    for (const { layer, zIndex } of layers) {
      if (layer.kind !== 'xyz' && layer.kind !== 'wms') continue
      activeIds.add(layer.id)
      const signature = layerSignature(layer)
      let entry = this.containers.get(layer.id)
      if (entry && entry.signature !== signature) {
        this.removeContainer(layer.id)
        entry = undefined
      }
      if (!entry) {
        const element = document.createElement('div')
        element.className = LAYER_CLASS
        element.dataset.nmapLayerId = layer.id
        element.setAttribute('aria-hidden', 'true')
        const host = document.body ?? document.documentElement
        if (!host) return
        host.appendChild(element)
        entry = {
          element,
          layer,
          signature,
          images: new Map(),
          status: null,
        }
        this.containers.set(layer.id, entry)
      }
      entry.layer = layer
      entry.element.style.display = layer.visible ? '' : 'none'
      entry.element.style.opacity = String(layer.opacity)
      entry.element.style.zIndex = String(zIndex)
      if (!layer.visible) {
        this.clearTiles(entry)
        entry.status = null
      }
    }

    for (const layerId of Array.from(this.containers.keys())) {
      if (!activeIds.has(layerId)) {
        this.removeContainer(layerId)
      }
    }

    this.scheduleRefresh()
  }

  public scheduleRefresh(): void {
    if (this.destroyed || this.frame !== null) return
    if (typeof requestAnimationFrame === 'function') {
      this.frame = requestAnimationFrame(() => {
        this.frame = null
        this.refresh()
      })
      return
    }
    this.frame = setTimeout(() => {
      this.frame = null
      this.refresh()
    }, 0) as unknown as number
  }

  public refresh(): void {
    if (this.destroyed) return
    const map = this.map
    const mapElement = resolveMapElement(map)
    if (!map || !mapElement) {
      for (const entry of this.containers.values()) {
        entry.element.style.display = 'none'
      }
      return
    }
    let center: [number, number] | null = null
    let zoom = Number.NaN
    try {
      center = map.getCenter?.() ?? null
      zoom = map.getZoom?.() ?? Number.NaN
    } catch {
      return
    }
    if (!center) return
    const rect = mapElement.getBoundingClientRect()
    const width = rect.width || mapElement.clientWidth
    const height = rect.height || mapElement.clientHeight
    if (width <= 0 || height <= 0) return

    for (const entry of this.containers.values()) {
      const layer = entry.layer
      if (!layer.visible) {
        entry.element.style.display = 'none'
        continue
      }
      entry.element.style.display = ''
      entry.element.style.left = `${rect.left}px`
      entry.element.style.top = `${rect.top}px`
      entry.element.style.width = `${width}px`
      entry.element.style.height = `${height}px`

      const layout = computeTileLayout({
        center,
        zoom,
        width,
        height,
        minZoom: layer.minZoom,
        maxZoom: layer.maxZoom,
      })
      this.syncTiles(entry, layer, layout.tiles)
    }
  }

  private syncTiles(entry: LayerEntry, layer: TileLayer, tiles: readonly VisibleTile[]): void {
    const visibleKeys = new Set<string>()
    for (const tile of tiles) {
      const url = tileUrlFor(layer, tile)
      if (!url) {
        this.reportStatus(entry, layer.id, 'error')
        continue
      }
      visibleKeys.add(url)
      let entryImage = entry.images.get(url)
      if (!entryImage) {
        const image = document.createElement('img')
        image.className = TILE_CLASS
        image.alt = ''
        image.decoding = 'async'
        image.draggable = false
        entryImage = { image, loaded: false, failed: false }
        const currentEntry = entryImage
        image.addEventListener('load', () => {
          currentEntry.loaded = true
          currentEntry.failed = false
          this.evaluateStatus(entry, layer.id)
        })
        image.addEventListener('error', () => {
          currentEntry.failed = true
          currentEntry.loaded = false
          this.evaluateStatus(entry, layer.id)
        })
        entry.images.set(url, entryImage)
        entry.element.appendChild(image)
        this.loadTile(url).then(
          (dataUrl) => {
            if (entry.images.get(url) !== currentEntry) return
            if (!dataUrl) {
              currentEntry.failed = true
              this.evaluateStatus(entry, layer.id)
              return
            }
            image.src = dataUrl
          },
          () => {
            if (entry.images.get(url) !== currentEntry) return
            currentEntry.failed = true
            this.evaluateStatus(entry, layer.id)
          },
        )
      }
      entryImage.image.style.left = `${tile.left}px`
      entryImage.image.style.top = `${tile.top}px`
      entryImage.image.style.width = `${tile.size}px`
      entryImage.image.style.height = `${tile.size}px`
    }

    for (const [url, entryImage] of entry.images) {
      if (visibleKeys.has(url)) continue
      entryImage.image.remove()
      entry.images.delete(url)
    }
    if (tiles.length > 0 && entry.images.size > 0) {
      this.evaluateStatus(entry, layer.id)
    }
  }

  private evaluateStatus(entry: LayerEntry, layerId: string): void {
    let hasError = false
    let hasLoaded = false
    for (const entryImage of entry.images.values()) {
      if (entryImage.failed) hasError = true
      if (entryImage.loaded) hasLoaded = true
    }
    if (hasError) {
      this.reportStatus(entry, layerId, 'error')
      return
    }
    if (hasLoaded) {
      this.reportStatus(entry, layerId, 'ok')
    }
  }

  private clearTiles(entry: LayerEntry): void {
    for (const entryImage of entry.images.values()) {
      entryImage.image.remove()
    }
    entry.images.clear()
  }

  private reportStatus(entry: LayerEntry, layerId: string, status: 'ok' | 'error'): void {
    if (this.containers.get(layerId) !== entry) return
    if (entry.status === status) return
    entry.status = status
    this.onStatus(layerId, status)
  }

  private removeContainer(layerId: string): void {
    const entry = this.containers.get(layerId)
    if (!entry) return
    this.clearTiles(entry)
    entry.element.remove()
    this.containers.delete(layerId)
  }

  public destroy(): void {
    this.destroyed = true
    if (this.frame !== null) {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.frame)
      else clearTimeout(this.frame)
      this.frame = null
    }
    for (const layerId of Array.from(this.containers.keys())) {
      this.removeContainer(layerId)
    }
    this.map = null
  }
}
