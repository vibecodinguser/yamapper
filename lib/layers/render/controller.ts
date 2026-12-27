/**
 * Контроллер отрисовки слоёв в MAIN-мире: векторные локальные слои и
 * тайловые подложки на одном экземпляре карты.
 */

import type { TileLayer } from '@/lib/layers/model'
import type { LayersRenderSnapshot } from '@/lib/layers/protocol'
import type { YmapsMapLike } from '@/lib/nmaps/map_discovery'
import { LayersVectorLayer } from './adapter'
import {
  LayersTileOverlay,
  type TileLoader,
  type TileOverlayMapLike,
  type TileStatusCallback,
} from './tile_overlay'

type LayersMap = YmapsMapLike & TileOverlayMapLike

export class LayersMapController {
  private readonly vector: LayersVectorLayer
  private readonly overlay: LayersTileOverlay
  private map: LayersMap | null = null
  private destroyed = false

  constructor(
    private readonly getMap: () => YmapsMapLike | null,
    loadTile: TileLoader,
    onTileStatus: TileStatusCallback = () => {},
  ) {
    this.vector = new LayersVectorLayer(this.getMap)
    this.overlay = new LayersTileOverlay(onTileStatus, loadTile)
  }

  public render(snapshot: LayersRenderSnapshot): void {
    if (this.destroyed) return
    this.syncMap()
    this.vector.render(snapshot)
    this.overlay.setLayers(this.tileLayers(snapshot))
  }

  /** Подхватывает новый экземпляр карты и переподписывается на её события. */
  public syncMap(): void {
    if (this.destroyed) return
    const nextMap = this.getMap() as LayersMap | null
    if (nextMap === this.map) return
    this.unbindMap()
    this.map = nextMap
    if (nextMap) {
      nextMap.events.add('boundschange', this.handleMapMove)
      nextMap.events.add('actiontick', this.handleMapMove)
    }
    this.overlay.setMap(nextMap)
    this.vector.syncMap()
  }

  private handleMapMove = (): void => {
    this.overlay.scheduleRefresh()
  }

  private tileLayers(
    snapshot: LayersRenderSnapshot,
  ): readonly { layer: TileLayer; zIndex: number }[] {
    const tiles: TileLayer[] = []
    for (const item of snapshot.layers) {
      if (item.layer.kind === 'xyz' || item.layer.kind === 'wms') {
        tiles.push(item.layer)
      }
    }
    // Верхний слой списка рисуется поверх остальных.
    return tiles.map((layer, index) => ({
      layer,
      zIndex: 1 + (tiles.length - index),
    }))
  }

  private unbindMap(): void {
    if (!this.map) return
    try {
      this.map.events.remove('boundschange', this.handleMapMove)
      this.map.events.remove('actiontick', this.handleMapMove)
    } catch {
      // Карта могла быть уже уничтожена
    }
  }

  public destroy(): void {
    this.destroyed = true
    this.unbindMap()
    this.map = null
    this.vector.destroy()
    this.overlay.destroy()
  }
}
