import { beforeEach, describe, expect, it } from 'vitest'
import { browser } from 'wxt/browser'
import {
  LAYER_VARIANTS_STORAGE_KEY,
  normalizeLayerVariants,
  readLayerVariants,
  setLayerVariant,
} from '@/lib/go_to_layer_variants'
import { LAYER_MAP_VARIANT, LAYER_SATELLITE_VARIANT } from '@/lib/go_to_sources'

describe('выбранные слои служб в хранилище', () => {
  beforeEach(async () => {
    await browser.storage.local.clear()
  })

  it('по умолчанию пусто: каждая служба берёт свой вариант по умолчанию', async () => {
    expect(await readLayerVariants()).toEqual({})
  })

  it('сохраняет слой службы, не задевая выбор остальных', async () => {
    await setLayerVariant('Google', LAYER_MAP_VARIANT)
    await setLayerVariant('GoogleEarth', LAYER_MAP_VARIANT)

    expect(
      (await browser.storage.local.get(LAYER_VARIANTS_STORAGE_KEY))[LAYER_VARIANTS_STORAGE_KEY],
    ).toEqual({ Google: LAYER_MAP_VARIANT, GoogleEarth: LAYER_MAP_VARIANT })
    expect(await readLayerVariants()).toEqual({
      Google: LAYER_MAP_VARIANT,
      GoogleEarth: LAYER_MAP_VARIANT,
    })
  })

  it('игнорирует неизвестные службы и незнакомые ключи вариантов', async () => {
    await browser.storage.local.set({
      [LAYER_VARIANTS_STORAGE_KEY]: {
        Google: 'satellite-plus',
        Unknown: LAYER_SATELLITE_VARIANT,
        // У HERE слоя в ссылке нет — запись для него не должна сохраняться.
        Here: LAYER_SATELLITE_VARIANT,
        GoogleEarth: LAYER_SATELLITE_VARIANT,
      },
    })

    expect(await readLayerVariants()).toEqual({ GoogleEarth: LAYER_SATELLITE_VARIANT })
  })

  it('приводит мусор в хранилище к пустому состоянию', () => {
    expect(normalizeLayerVariants('nope')).toEqual({})
    expect(normalizeLayerVariants(null)).toEqual({})
    expect(normalizeLayerVariants([LAYER_MAP_VARIANT])).toEqual({})
  })
})
