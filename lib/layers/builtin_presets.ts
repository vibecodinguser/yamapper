/**
 * Готовые наборы слоёв.
 *
 * Слои НСПД ПКК состоят из двух WMS-сервисов: геометрии и подписей
 * кадастровых номеров. Сервер НСПД не принимает несколько `LAYERS` в одном
 * запросе, поэтому подписи подключаются отдельным слоем поверх геометрии.
 */

import type { MessageKey, TranslateFn } from '@/lib/i18n'
import { createTileLayer, type LayerPreset } from './model'

const NSPD_WMS_BASE = 'https://nspd.gov.ru/api/aeggis/v4'

type BuiltinLayerSpec = {
  id: string
  nameKey: MessageKey
  layerId: string
}

type BuiltinPresetSpec = {
  id: string
  nameKey: MessageKey
  layers: readonly BuiltinLayerSpec[]
}

const BUILTIN_PRESET_SPECS: readonly BuiltinPresetSpec[] = [
  {
    id: 'builtin-nspd-pkk-parcels',
    nameKey: 'layers.builtinNspdParcels',
    layers: [
      {
        id: 'builtin-nspd-pkk-parcel-labels',
        nameKey: 'layers.builtinNspdParcelsLabels',
        layerId: '876367',
      },
      {
        id: 'builtin-nspd-pkk-parcels',
        nameKey: 'layers.builtinNspdParcelsLayer',
        layerId: '36048',
      },
    ],
  },
  {
    id: 'builtin-nspd-pkk-buildings',
    nameKey: 'layers.builtinNspdBuildings',
    layers: [
      {
        id: 'builtin-nspd-pkk-building-labels',
        nameKey: 'layers.builtinNspdBuildingsLabels',
        layerId: '855342',
      },
      {
        id: 'builtin-nspd-pkk-buildings',
        nameKey: 'layers.builtinNspdBuildingsLayer',
        layerId: '36049',
      },
    ],
  },
]

export const buildBuiltinLayerPresets = (t: TranslateFn): LayerPreset[] =>
  BUILTIN_PRESET_SPECS.map((spec) => ({
    id: spec.id,
    name: t(spec.nameKey),
    createdAt: 0,
    layers: spec.layers.map((layer) =>
      createTileLayer({
        id: layer.id,
        kind: 'wms',
        name: t(layer.nameKey),
        url: `${NSPD_WMS_BASE}/${layer.layerId}/wms`,
        wmsLayers: layer.layerId,
        wmsVersion: '1.3.0',
        wmsFormat: 'image/png',
        wmsCrs: 'EPSG:3857',
        createdAt: 0,
      }),
    ),
  }))
