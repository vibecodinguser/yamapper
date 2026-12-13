// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import {
  applyLayerVariants,
  getActiveLayerVariant,
  LAYER_VARIANTS_STORAGE_KEY,
  loadLayerVariants,
  selectLayerVariant,
} from '@/lib/go_to_layer_variants'
import { LAYER_MAP_VARIANT, LAYER_SATELLITE_VARIANT } from '@/lib/go_to_sources'

describe('активный слой службы', () => {
  beforeEach(async () => {
    await browser.storage.local.clear()
    await loadLayerVariants()
  })

  it('без сохранённого выбора отдаёт слой по умолчанию', () => {
    expect(getActiveLayerVariant('Google')).toBe(LAYER_SATELLITE_VARIANT)
    expect(getActiveLayerVariant('Here')).toBe(LAYER_SATELLITE_VARIANT)
    expect(getActiveLayerVariant('Strava')).toBe(LAYER_SATELLITE_VARIANT)
  })

  it('у служб без вариантов подложки слоя нет', () => {
    expect(getActiveLayerVariant('2GIS')).toBeUndefined()
    expect(getActiveLayerVariant('OpenStreetMap')).toBeUndefined()
    expect(getActiveLayerVariant('Нет такой службы')).toBeUndefined()
  })

  it('после выбора отдаёт сохранённый слой и не трогает остальные', () => {
    selectLayerVariant('Google', LAYER_MAP_VARIANT)

    expect(getActiveLayerVariant('Google')).toBe(LAYER_MAP_VARIANT)
    expect(getActiveLayerVariant('Here')).toBe(LAYER_SATELLITE_VARIANT)
  })

  it('принимает состояние из хранилища и сообщает об изменении', () => {
    expect(applyLayerVariants({ Google: LAYER_MAP_VARIANT })).toBe(true)
    expect(getActiveLayerVariant('Google')).toBe(LAYER_MAP_VARIANT)
    // То же состояние повторно — изменения нет.
    expect(applyLayerVariants({ Google: LAYER_MAP_VARIANT })).toBe(false)
  })

  it('мусор в хранилище откатывает службу к спутнику', () => {
    applyLayerVariants({ Google: 'satellite-plus' })

    expect(getActiveLayerVariant('Google')).toBe(LAYER_SATELLITE_VARIANT)
  })

  it('читает выбор из хранилища при загрузке', async () => {
    await browser.storage.local.set({
      [LAYER_VARIANTS_STORAGE_KEY]: { Bing: LAYER_MAP_VARIANT },
    })

    await loadLayerVariants()

    expect(getActiveLayerVariant('Bing')).toBe(LAYER_MAP_VARIANT)
    expect(getActiveLayerVariant('Google')).toBe(LAYER_SATELLITE_VARIANT)
  })
})
