import { describe, expect, it } from 'vitest'
import {
  addLayerToState,
  addPresetToState,
  applyPresetToState,
  collectReferencedLocalLayerIds,
  createEmptyLayersState,
  createLayerPreset,
  createLocalLayer,
  createTileLayer,
  LAYER_DEFAULT_COLOR,
  layerNameFromFileName,
  moveLayerInState,
  normalizeHexColor,
  normalizeLayersState,
  removeLayerFromState,
  removePresetFromState,
  updateLayerInState,
} from '@/lib/layers/model'

const localLayer = createLocalLayer({
  id: 'local-1',
  name: 'Дороги',
  sourceFileName: 'roads.geojson',
  featureCount: 3,
})

const tileLayer = createTileLayer({
  id: 'tile-1',
  kind: 'xyz',
  name: 'Схема',
  url: 'https://tiles.example.com/{z}/{x}/{y}.png',
})

describe('normalizeLayersState', () => {
  it('возвращает пустое состояние для мусора', () => {
    expect(normalizeLayersState(null)).toEqual(createEmptyLayersState())
    expect(normalizeLayersState('abc')).toEqual(createEmptyLayersState())
  })

  it('отбрасывает слои без id, неизвестного типа и без URL', () => {
    const normalized = normalizeLayersState({
      layers: [
        { id: '', kind: 'local' },
        { id: 'a', kind: 'unknown' },
        { id: 'b', kind: 'xyz', url: '' },
        { id: 'c', kind: 'wms', url: 'https://wms.example.com' },
        { id: 'c', kind: 'xyz', url: 'https://tiles.example.com/{z}/{x}/{y}' },
        localLayer,
      ],
      presets: [
        { id: 'p1', name: 'Пресет', layers: [tileLayer] },
        { id: 'p1', name: 'Дубль', layers: [] },
        { id: '', name: 'Без id', layers: [] },
      ],
    })
    expect(normalized.layers.map((layer) => layer.id)).toEqual(['c', 'local-1'])
    expect(normalized.presets.map((preset) => preset.id)).toEqual(['p1'])
    expect(normalized.presets[0]?.layers).toHaveLength(1)
  })

  it('нормализует стиль, прозрачность и диапазон зумов', () => {
    const normalized = normalizeLayersState({
      layers: [
        {
          ...localLayer,
          opacity: 2,
          style: { color: '#ABC', strokeWidth: 100, fillOpacity: -1 },
        },
        {
          ...tileLayer,
          kind: 'wms',
          opacity: -1,
          minZoom: 12,
          maxZoom: 4,
          wmsLayers: '  ns:layer ',
          wmsVersion: '1.3.0',
          wmsFormat: '',
        },
      ],
    })
    const local = normalized.layers[0]
    expect(local?.opacity).toBe(1)
    if (local?.kind === 'local') {
      expect(local.style).toEqual({ color: '#aabbcc', strokeWidth: 12, fillOpacity: 0 })
    }
    const wms = normalized.layers[1]
    expect(wms?.opacity).toBe(0)
    if (wms?.kind === 'wms') {
      expect(wms.minZoom).toBe(4)
      expect(wms.maxZoom).toBe(12)
      expect(wms.wmsLayers).toBe('ns:layer')
      expect(wms.wmsVersion).toBe('1.3.0')
      expect(wms.wmsFormat).toBe('image/png')
    }
  })
})

describe('normalizeHexColor', () => {
  it('понимает короткую запись и откатывается на цвет по умолчанию', () => {
    expect(normalizeHexColor('#abc')).toBe('#aabbcc')
    expect(normalizeHexColor('#A1B2C3')).toBe('#a1b2c3')
    expect(normalizeHexColor('red')).toBe(LAYER_DEFAULT_COLOR)
    expect(normalizeHexColor(undefined)).toBe(LAYER_DEFAULT_COLOR)
  })
})

describe('операции над слоями', () => {
  it('добавляет новый слой сверху списка', () => {
    const state = addLayerToState({ ...createEmptyLayersState(), layers: [localLayer] }, tileLayer)
    expect(state.layers.map((layer) => layer.id)).toEqual(['tile-1', 'local-1'])
  })

  it('обновляет видимость, прозрачность и стиль локального слоя', () => {
    const state = updateLayerInState(
      { ...createEmptyLayersState(), layers: [localLayer] },
      localLayer.id,
      { visible: false, opacity: 0.5, style: { ...localLayer.style, color: '#ff0000' } },
    )
    const updated = state.layers[0]
    expect(updated?.visible).toBe(false)
    expect(updated?.opacity).toBe(0.5)
    if (updated?.kind === 'local') {
      expect(updated.style.color).toBe('#ff0000')
    }
  })

  it('переставляет слой только внутри границ', () => {
    const state = { ...createEmptyLayersState(), layers: [tileLayer, localLayer] }
    expect(moveLayerInState(state, 'local-1', -1).layers.map((layer) => layer.id)).toEqual([
      'local-1',
      'tile-1',
    ])
    expect(moveLayerInState(state, 'tile-1', -1)).toBe(state)
    expect(moveLayerInState(state, 'local-1', 1)).toBe(state)
  })

  it('удаляет слой и не трогает остальные', () => {
    const state = { ...createEmptyLayersState(), layers: [tileLayer, localLayer] }
    expect(removeLayerFromState(state, 'tile-1').layers.map((layer) => layer.id)).toEqual([
      'local-1',
    ])
  })
})

describe('пресеты', () => {
  it('создаёт пресет из копий слоёв и сохраняет порядок', () => {
    const preset = createLayerPreset('Мой набор', [tileLayer, localLayer], {
      id: 'preset-1',
      createdAt: 10,
    })
    expect(preset).toMatchObject({ id: 'preset-1', name: 'Мой набор', createdAt: 10 })
    expect(preset.layers.map((layer) => layer.id)).toEqual(['tile-1', 'local-1'])
    expect(preset.layers[0]).not.toBe(tileLayer)
  })

  it('добавляет и удаляет пресеты', () => {
    const preset = createLayerPreset('Набор', [tileLayer], { id: 'preset-1' })
    const withPreset = addPresetToState(createEmptyLayersState(), preset)
    expect(withPreset.presets).toHaveLength(1)
    expect(removePresetFromState(withPreset, 'preset-1').presets).toEqual([])
  })

  it('применяет пресет и пропускает локальные слои без геометрии', () => {
    const preset = createLayerPreset('Набор', [tileLayer, localLayer], { id: 'preset-1' })
    const state = addPresetToState({ ...createEmptyLayersState(), layers: [localLayer] }, preset)

    const missing = applyPresetToState(state, 'preset-1', new Set())
    expect(missing.skippedLocalLayers).toBe(1)
    expect(missing.state.layers.map((layer) => layer.id)).toEqual(['tile-1'])
    expect(missing.state.presets).toHaveLength(1)

    const available = applyPresetToState(state, 'preset-1', new Set(['local-1']))
    expect(available.skippedLocalLayers).toBe(0)
    expect(available.state.layers.map((layer) => layer.id)).toEqual(['tile-1', 'local-1'])
  })

  it('возвращает исходное состояние для неизвестного пресета', () => {
    const state = createEmptyLayersState()
    expect(applyPresetToState(state, 'нет', new Set()).state).toBe(state)
  })

  it('собирает локальные id из слоёв и пресетов', () => {
    const preset = createLayerPreset('Набор', [localLayer], { id: 'preset-1' })
    const state = addPresetToState({ ...createEmptyLayersState(), layers: [tileLayer] }, preset)
    expect(collectReferencedLocalLayerIds(state)).toEqual(new Set(['local-1']))
  })
})

describe('layerNameFromFileName', () => {
  it('отбрасывает последнее расширение', () => {
    expect(layerNameFromFileName('roads.geojson')).toBe('roads')
    expect(layerNameFromFileName('archive.tar.gz')).toBe('archive.tar')
    expect(layerNameFromFileName('  ')).toBe('Слой')
  })
})
