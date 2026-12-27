/**
 * Сборка снимка слоёв для MAIN-мира.
 *
 * Изолированный мир читает метаданные из `storage.local`, геометрию — через
 * background, и отдаёт MAIN-миру единый снимок. Локальные слои без геометрии
 * в снимок не попадают: рисовать нечего, а карточка в попапе всё равно
 * показывает их по метаданным.
 */

import type { LayerGeometry, LayersState } from './model'
import type { LayersRenderSnapshot } from './protocol'

export const buildLayersSnapshot = (
  state: LayersState,
  geometryById: ReadonlyMap<string, LayerGeometry | null>,
  revision: number,
): LayersRenderSnapshot => {
  const layers: LayersRenderSnapshot['layers'] = []
  for (const layer of state.layers) {
    if (layer.kind === 'local') {
      const geometry = geometryById.get(layer.id)
      if (!geometry) continue
      layers.push({ layer, geometry })
      continue
    }
    layers.push({ layer })
  }
  return { revision, layers }
}

/** id локальных слоёв, для которых нужно загрузить геометрию. */
export const collectLocalGeometryIds = (state: LayersState): string[] =>
  state.layers.filter((layer) => layer.kind === 'local').map((layer) => layer.id)
