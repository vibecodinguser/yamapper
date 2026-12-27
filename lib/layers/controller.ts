/**
 * Контроллер изолированного мира: превращает состояние слоёв из
 * `storage.local` в снимок для MAIN-мира и пересылает статусы тайлов попапу.
 */

import { createEmptyLayersState, type Layer, type LayerGeometry, type LayersState } from './model'
import {
  type LayersRenderSnapshot,
  type LayersTileStatus,
  postLayersTileStatusToFrame,
} from './protocol'
import { buildLayersSnapshot } from './snapshot'
import { isTileUrlAllowedByLayers } from './tile_url'

export type LayersContentControllerOptions = {
  getState: () => Promise<LayersState>
  getGeometry: (layerId: string) => Promise<LayerGeometry | null>
  postSnapshot: (snapshot: LayersRenderSnapshot) => void
  getPopupFrameWindow: () => Window | null
  postTileStatusToFrame?: (target: Window | null, status: LayersTileStatus) => void
}

export class LayersContentController {
  private readonly geometryCache = new Map<string, LayerGeometry>()
  private readonly statuses = new Map<string, 'ok' | 'error'>()
  private revision = 0
  private refreshToken = 0
  private disposed = false
  private layers: readonly Layer[] = []
  private currentSnapshot: LayersRenderSnapshot = { revision: 0, layers: [] }

  constructor(private readonly options: LayersContentControllerOptions) {}

  /** Разрешён ли запрос тайла текущими слоями (защита от чужих URL из MAIN-мира). */
  public isTileUrlAllowed(url: string): boolean {
    return isTileUrlAllowedByLayers(url, this.layers)
  }

  /** Перечитывает состояние и публикует свежий снимок в MAIN-мир. */
  public async refresh(): Promise<void> {
    if (this.disposed) return
    const token = ++this.refreshToken
    let state: LayersState
    try {
      state = await this.options.getState()
    } catch (error: unknown) {
      console.warn('[yamapper] load layers state failed:', error)
      state = createEmptyLayersState()
    }
    if (this.disposed || token !== this.refreshToken) return

    const localIds = state.layers.filter((layer) => layer.kind === 'local').map((layer) => layer.id)
    await Promise.all(
      localIds.map(async (layerId) => {
        if (this.geometryCache.has(layerId)) return
        try {
          const geometry = await this.options.getGeometry(layerId)
          if (geometry) {
            this.geometryCache.set(layerId, geometry)
          }
        } catch (error: unknown) {
          console.warn('[yamapper] load layer geometry failed:', error)
        }
      }),
    )
    if (this.disposed || token !== this.refreshToken) return

    // Геометрия удалённых слоёв больше не нужна и не должна висеть в памяти.
    const localIdSet = new Set(localIds)
    const layerIdSet = new Set(state.layers.map((layer) => layer.id))
    for (const cachedId of Array.from(this.geometryCache.keys())) {
      if (!localIdSet.has(cachedId)) this.geometryCache.delete(cachedId)
    }
    for (const layerId of Array.from(this.statuses.keys())) {
      if (!layerIdSet.has(layerId)) {
        this.statuses.delete(layerId)
      }
    }

    this.layers = state.layers
    this.revision += 1
    this.currentSnapshot = buildLayersSnapshot(state, this.geometryCache, this.revision)
    this.options.postSnapshot(this.currentSnapshot)
  }

  /** Повторно отправляет последний снимок по запросу MAIN-мира. */
  public publishCurrent(): void {
    if (this.disposed) return
    this.options.postSnapshot(this.currentSnapshot)
  }

  public handleTileStatus(status: LayersTileStatus): void {
    if (this.disposed) return
    this.statuses.set(status.layerId, status.status)
    this.sendStatusToPopup(status)
  }

  public handleTileStatusRequest(): void {
    if (this.disposed) return
    for (const [layerId, status] of this.statuses) {
      this.sendStatusToPopup({ layerId, status })
    }
  }

  private sendStatusToPopup(status: LayersTileStatus): void {
    const target = this.options.getPopupFrameWindow()
    const post = this.options.postTileStatusToFrame ?? postLayersTileStatusToFrame
    post(target, status)
  }

  public dispose(): void {
    this.disposed = true
    this.layers = []
    this.geometryCache.clear()
    this.statuses.clear()
  }
}
