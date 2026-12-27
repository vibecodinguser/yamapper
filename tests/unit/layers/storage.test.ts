import { beforeEach, describe, expect, it } from 'vitest'
import {
  createTileLayer,
  LAYERS_BUTTON_ENABLED_STORAGE_KEY,
  LAYERS_STATE_STORAGE_KEY,
} from '@/lib/layers/model'
import {
  getStoredLayersButtonEnabled,
  getStoredLayersState,
  setStoredLayersButtonEnabled,
  setStoredLayersState,
  updateStoredLayersState,
} from '@/lib/layers/storage'
import { resetBrowserMocks } from '../../setup/browser_mock'

const tileLayer = createTileLayer({
  id: 'tile-1',
  kind: 'xyz',
  name: 'Схема',
  url: 'https://tiles.example.com/{z}/{x}/{y}.png',
})

describe('layers storage', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
  })

  it('возвращает пустое состояние, если ничего не сохранено', async () => {
    expect(await getStoredLayersState()).toEqual({ layers: [], presets: [] })
  })

  it('сохраняет и нормализует состояние', async () => {
    const saved = await setStoredLayersState({ layers: [tileLayer], presets: [] })
    expect(saved.layers).toHaveLength(1)
    expect(await getStoredLayersState()).toEqual({ layers: [tileLayer], presets: [] })
  })

  it('атомарно обновляет состояние', async () => {
    await setStoredLayersState({ layers: [], presets: [] })
    await updateStoredLayersState((current) => ({
      ...current,
      layers: [tileLayer],
    }))

    expect(await getStoredLayersState()).toEqual({ layers: [tileLayer], presets: [] })
  })

  it('по умолчанию включает кнопку слоёв', async () => {
    expect(await getStoredLayersButtonEnabled()).toBe(true)
  })

  it('сохраняет и читает флаг кнопки', async () => {
    await setStoredLayersButtonEnabled(false)
    expect(await getStoredLayersButtonEnabled()).toBe(false)
    expect(await browserStorageGet()).toBe(false)

    await setStoredLayersButtonEnabled(true)
    expect(await getStoredLayersButtonEnabled()).toBe(true)
  })
})

const browserStorageGet = async (): Promise<unknown> => {
  const { browser } = await import('wxt/browser')
  const stored = await browser.storage.local.get(LAYERS_BUTTON_ENABLED_STORAGE_KEY)
  return stored[LAYERS_BUTTON_ENABLED_STORAGE_KEY]
}

// Проверяет, что состояние лежит под ожидаемым ключом хранилища.
describe('layers storage key', () => {
  it('использует стабильный ключ состояния', () => {
    expect(LAYERS_STATE_STORAGE_KEY).toBe('yamapper.layers.state.v1')
  })
})
