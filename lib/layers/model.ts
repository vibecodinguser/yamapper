/**
 * Модель временных референсных слоёв.
 *
 * Здесь только данные и чистые операции над ними: метаданные слоёв и пресеты
 * лежат в `browser.storage.local`, геометрия локальных слоёв — в IndexedDB.
 * Ни карты, ни React этот модуль не знает.
 */

export const LAYERS_STATE_STORAGE_KEY = 'yamapper.layers.state.v1'
export const LAYERS_BUTTON_ENABLED_STORAGE_KEY = 'layers_button_enabled'

/** Предельный размер одного локального файла слоя. */
export const LOCAL_LAYER_MAX_BYTES = 50 * 1024 * 1024
/** Предельный суммарный размер геометрии всех локальных слоёв. */
export const LAYERS_TOTAL_MAX_BYTES = 200 * 1024 * 1024

export const LAYER_MAX_ZOOM = 24
export const LAYER_DEFAULT_COLOR = '#1e88e5'
export const LAYER_DEFAULT_STROKE_WIDTH = 2
export const LAYER_DEFAULT_FILL_OPACITY = 0.2

export type LayerKind = 'local' | 'xyz' | 'wms'

export type LayerStyle = {
  color: string
  strokeWidth: number
  fillOpacity: number
}

export type LocalLayer = {
  id: string
  kind: 'local'
  name: string
  visible: boolean
  opacity: number
  style: LayerStyle
  sourceFileName: string
  featureCount: number
  createdAt: number
}

export type WmsVersion = '1.1.1' | '1.3.0'
export type WmsCrs = 'EPSG:3857'

export type TileLayer = {
  id: string
  kind: 'xyz' | 'wms'
  name: string
  visible: boolean
  opacity: number
  /** Шаблон XYZ с `{z}/{x}/{y}` или базовый URL WMS. */
  url: string
  wmsLayers?: string
  wmsVersion?: WmsVersion
  wmsFormat?: string
  wmsCrs?: WmsCrs
  minZoom?: number
  maxZoom?: number
  createdAt: number
}

export type Layer = LocalLayer | TileLayer

export type LayerPreset = {
  id: string
  name: string
  createdAt: number
  layers: Layer[]
}

export type LayersState = {
  layers: Layer[]
  presets: LayerPreset[]
}

export type LayerPoint = {
  id: string
  coords: [number, number]
  name?: string
}

export type LayerPath = {
  id: string
  coords: number[][]
  closed: boolean
  name?: string
}

export type LayerGeometry = {
  points: LayerPoint[]
  paths: LayerPath[]
}

export const createDefaultLayerStyle = (): LayerStyle => ({
  color: LAYER_DEFAULT_COLOR,
  strokeWidth: LAYER_DEFAULT_STROKE_WIDTH,
  fillOpacity: LAYER_DEFAULT_FILL_OPACITY,
})

export const createEmptyLayersState = (): LayersState => ({ layers: [], presets: [] })

let fallbackIdCounter = 0

/** Генерирует id слоя; в среде без `crypto.randomUUID` — счётчик. */
export const createLayerId = (prefix = 'layer'): string => {
  const cryptoApi = globalThis.crypto as Crypto | undefined
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `${prefix}-${cryptoApi.randomUUID()}`
  }
  fallbackIdCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${fallbackIdCounter}`
}

export const normalizeHexColor = (value: unknown): string => {
  if (typeof value !== 'string') return LAYER_DEFAULT_COLOR
  const trimmed = value.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase()
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [r, g, b] = trimmed.slice(1).split('')
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  return LAYER_DEFAULT_COLOR
}

const clampNumber = (value: unknown, min: number, max: number, fallback: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

export const normalizeLayerStyle = (value: unknown): LayerStyle => {
  const record =
    value && typeof value === 'object' ? (value as Record<string, unknown>) : ({} as const)
  return {
    color: normalizeHexColor(record.color),
    strokeWidth: clampNumber(record.strokeWidth, 1, 12, LAYER_DEFAULT_STROKE_WIDTH),
    fillOpacity: clampNumber(record.fillOpacity, 0, 1, LAYER_DEFAULT_FILL_OPACITY),
  }
}

const normalizeOpacity = (value: unknown): number => clampNumber(value, 0, 1, 1)

const normalizeZoom = (value: unknown): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  const rounded = Math.round(value)
  if (rounded < 0 || rounded > LAYER_MAX_ZOOM) return undefined
  return rounded
}

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

const normalizeLayer = (value: unknown): Layer | null => {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (!isNonEmptyString(record.id)) return null
  const kind = record.kind
  if (kind !== 'local' && kind !== 'xyz' && kind !== 'wms') return null
  if (!isNonEmptyString(record.url) && kind !== 'local') return null

  const base = {
    id: record.id.trim(),
    name: isNonEmptyString(record.name) ? record.name.trim() : 'Слой',
    visible: record.visible === undefined ? true : Boolean(record.visible),
    opacity: normalizeOpacity(record.opacity),
    createdAt: typeof record.createdAt === 'number' ? record.createdAt : 0,
  }

  if (kind === 'local') {
    const featureCount =
      typeof record.featureCount === 'number' && Number.isFinite(record.featureCount)
        ? Math.max(0, Math.round(record.featureCount))
        : 0
    return {
      ...base,
      kind: 'local',
      style: normalizeLayerStyle(record.style),
      sourceFileName: isNonEmptyString(record.sourceFileName) ? record.sourceFileName : base.name,
      featureCount,
    }
  }

  const minZoom = normalizeZoom(record.minZoom)
  const maxZoom = normalizeZoom(record.maxZoom)
  const tileLayer: TileLayer = {
    ...base,
    kind,
    url: String(record.url).trim(),
  }

  if (minZoom !== undefined) tileLayer.minZoom = minZoom
  if (maxZoom !== undefined) tileLayer.maxZoom = maxZoom
  if (minZoom !== undefined && maxZoom !== undefined && minZoom > maxZoom) {
    tileLayer.minZoom = maxZoom
    tileLayer.maxZoom = minZoom
  }

  if (kind === 'wms') {
    tileLayer.wmsLayers = typeof record.wmsLayers === 'string' ? record.wmsLayers.trim() : ''
    tileLayer.wmsVersion = record.wmsVersion === '1.3.0' ? '1.3.0' : '1.1.1'
    tileLayer.wmsFormat = isNonEmptyString(record.wmsFormat) ? record.wmsFormat.trim() : 'image/png'
    tileLayer.wmsCrs = record.wmsCrs === 'EPSG:3857' ? 'EPSG:3857' : 'EPSG:3857'
  }

  return tileLayer
}

const normalizeLayerList = (value: unknown): Layer[] => {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const layers: Layer[] = []
  for (const item of value) {
    const layer = normalizeLayer(item)
    if (!layer || seen.has(layer.id)) continue
    seen.add(layer.id)
    layers.push(layer)
  }
  return layers
}

const normalizePreset = (value: unknown): LayerPreset | null => {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  if (!isNonEmptyString(record.id)) return null
  return {
    id: record.id.trim(),
    name: isNonEmptyString(record.name) ? record.name.trim() : 'Пресет',
    createdAt: typeof record.createdAt === 'number' ? record.createdAt : 0,
    layers: normalizeLayerList(record.layers),
  }
}

/** Приводит состояние из хранилища к безопасному виду. */
export const normalizeLayersState = (value: unknown): LayersState => {
  if (!value || typeof value !== 'object') return createEmptyLayersState()
  const record = value as Record<string, unknown>
  const layers = normalizeLayerList(record.layers)
  const presets: LayerPreset[] = []
  const seenPresets = new Set<string>()
  if (Array.isArray(record.presets)) {
    for (const item of record.presets) {
      const preset = normalizePreset(item)
      if (!preset || seenPresets.has(preset.id)) continue
      seenPresets.add(preset.id)
      presets.push(preset)
    }
  }
  return { layers, presets }
}

export const createLocalLayer = ({
  id = createLayerId('local'),
  name,
  sourceFileName,
  featureCount,
  createdAt = Date.now(),
}: {
  id?: string
  name: string
  sourceFileName: string
  featureCount: number
  createdAt?: number
}): LocalLayer => ({
  id,
  kind: 'local',
  name: name.trim() || sourceFileName,
  visible: true,
  opacity: 1,
  style: createDefaultLayerStyle(),
  sourceFileName,
  featureCount,
  createdAt,
})

export const createTileLayer = ({
  id = createLayerId('tile'),
  kind,
  name,
  url,
  wmsLayers,
  wmsVersion,
  wmsFormat,
  wmsCrs,
  minZoom,
  maxZoom,
  createdAt = Date.now(),
}: {
  id?: string
  kind: 'xyz' | 'wms'
  name: string
  url: string
  wmsLayers?: string
  wmsVersion?: WmsVersion
  wmsFormat?: string
  wmsCrs?: WmsCrs
  minZoom?: number
  maxZoom?: number
  createdAt?: number
}): TileLayer => {
  const layer: TileLayer = {
    id,
    kind,
    name: name.trim() || (kind === 'xyz' ? 'XYZ' : 'WMS'),
    visible: true,
    opacity: 1,
    url: url.trim(),
    createdAt,
  }
  if (minZoom !== undefined) layer.minZoom = minZoom
  if (maxZoom !== undefined) layer.maxZoom = maxZoom
  if (kind === 'wms') {
    layer.wmsLayers = wmsLayers?.trim() ?? ''
    layer.wmsVersion = wmsVersion ?? '1.1.1'
    layer.wmsFormat = wmsFormat?.trim() || 'image/png'
    layer.wmsCrs = wmsCrs ?? 'EPSG:3857'
  }
  return layer
}

export type LayerPatch = Partial<Omit<LocalLayer, 'id' | 'kind'>> &
  Partial<Omit<TileLayer, 'id' | 'kind'>>

export const addLayerToState = (state: LayersState, layer: Layer): LayersState => ({
  ...state,
  layers: [layer, ...state.layers],
})

export const updateLayerInState = (
  state: LayersState,
  layerId: string,
  patch: LayerPatch,
): LayersState => ({
  ...state,
  layers: state.layers.map((layer) =>
    layer.id === layerId ? (normalizeLayer({ ...layer, ...patch }) ?? layer) : layer,
  ),
})

export const removeLayerFromState = (state: LayersState, layerId: string): LayersState => ({
  ...state,
  layers: state.layers.filter((layer) => layer.id !== layerId),
})

/** Меняет порядок слоя: `direction = -1` — выше в списке, `1` — ниже. */
export const moveLayerInState = (
  state: LayersState,
  layerId: string,
  direction: -1 | 1,
): LayersState => {
  const index = state.layers.findIndex((layer) => layer.id === layerId)
  const nextIndex = index + direction
  if (index < 0 || nextIndex < 0 || nextIndex >= state.layers.length) return state
  const layers = [...state.layers]
  const [moved] = layers.splice(index, 1)
  if (!moved) return state
  layers.splice(nextIndex, 0, moved)
  return { ...state, layers }
}

export const createLayerPreset = (
  name: string,
  layers: readonly Layer[],
  {
    id = createLayerId('preset'),
    createdAt = Date.now(),
  }: { id?: string; createdAt?: number } = {},
): LayerPreset => ({
  id,
  name: name.trim() || 'Пресет',
  createdAt,
  layers: normalizeLayerList(layers.map((layer) => ({ ...layer }))),
})

export const addPresetToState = (state: LayersState, preset: LayerPreset): LayersState => ({
  ...state,
  presets: [preset, ...state.presets.filter((item) => item.id !== preset.id)],
})

export const removePresetFromState = (state: LayersState, presetId: string): LayersState => ({
  ...state,
  presets: state.presets.filter((preset) => preset.id !== presetId),
})

export type ApplyPresetResult = {
  state: LayersState
  skippedLocalLayers: number
}

/** id локальных слоёв, на которые ссылается состояние или его пресеты. */
export const collectReferencedLocalLayerIds = (state: LayersState): Set<string> => {
  const ids = new Set<string>()
  for (const layer of state.layers) {
    if (layer.kind === 'local') ids.add(layer.id)
  }
  for (const preset of state.presets) {
    for (const layer of preset.layers) {
      if (layer.kind === 'local') ids.add(layer.id)
    }
  }
  return ids
}

/** id локальных слоёв, которые сейчас есть в списке слоёв. */
export const getLocalLayerIds = (state: LayersState): string[] =>
  state.layers.filter((layer) => layer.kind === 'local').map((layer) => layer.id)

/**
 * Применяет пресет: заменяет текущий набор слоёв слоями пресета.
 * Локальные слои без сохранённой геометрии пропускаются.
 */
export const applyPresetToState = (
  state: LayersState,
  presetId: string,
  availableLocalIds: ReadonlySet<string>,
): ApplyPresetResult => {
  const preset = state.presets.find((item) => item.id === presetId)
  if (!preset) return { state, skippedLocalLayers: 0 }

  let skippedLocalLayers = 0
  const layers: Layer[] = []
  for (const layer of preset.layers) {
    if (layer.kind === 'local' && !availableLocalIds.has(layer.id)) {
      skippedLocalLayers += 1
      continue
    }
    layers.push(normalizeLayer(layer) ?? layer)
  }

  return {
    state: {
      ...state,
      layers,
    },
    skippedLocalLayers,
  }
}

/** Имя слоя из имени файла: расширение отбрасывается. */
export const layerNameFromFileName = (fileName: string): string => {
  const trimmed = fileName.trim()
  const dotIndex = trimmed.lastIndexOf('.')
  if (dotIndex <= 0) return trimmed || 'Слой'
  return trimmed.slice(0, dotIndex)
}
