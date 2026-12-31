// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleFetchLayerTile, handleSearchNspdCadastral } from '@/lib/background/layers_handlers'
import type { MessageHandler } from '@/lib/background/message_router'
import type { TileLayer } from '@/lib/layers/model'
import { setStoredLayersState } from '@/lib/layers/storage'
import { wgs84ToMercator } from '@/lib/nspd/coordinates'
import { EXTENSION_ID, permissionsMock, resetBrowserMocks } from '../../setup/browser_mock'

const nmapsSender = {
  id: EXTENSION_ID,
  tab: { id: 42, url: 'https://n.maps.yandex.ru/#!/objects/1' },
}

const tileLayer: TileLayer = {
  id: 'tile-1',
  kind: 'xyz',
  name: 'Схема',
  visible: true,
  opacity: 1,
  url: 'https://tiles.example.com/{z}/{x}/{y}.png',
  createdAt: 1,
}

const callHandler = (
  handler: MessageHandler,
  message: Record<string, unknown>,
  sender = nmapsSender,
): Promise<unknown> =>
  new Promise((resolve) => {
    handler(message, sender, resolve)
  })

const createImageResponse = (
  bytes: number[] = [1, 2, 3],
  contentType = 'image/png',
  ok = true,
): unknown => ({
  ok,
  headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null) },
  arrayBuffer: async () => new Uint8Array(bytes).buffer,
})

describe('handleFetchLayerTile', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
    await setStoredLayersState({ layers: [tileLayer], presets: [] })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('скачивает разрешённый тайл и возвращает data URL', async () => {
    const fetchMock = vi.fn(async () => createImageResponse([1, 2, 3], 'image/png'))
    vi.stubGlobal('fetch', fetchMock)

    const response = await callHandler(handleFetchLayerTile, {
      url: 'https://tiles.example.com/13/4982/2945.png',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://tiles.example.com/13/4982/2945.png',
      expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }),
    )
    expect(response).toEqual({
      ok: true,
      dataUrl: `data:image/png;base64,${btoa(String.fromCharCode(1, 2, 3))}`,
    })
  })

  it('не скачивает адрес, не совпадающий с добавленными слоями', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await callHandler(handleFetchLayerTile, {
      url: 'https://evil.example.com/13/1/2.png',
    })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(response).toEqual({ ok: false })
  })

  it('считает ошибкой не-картинку и неуспешный HTTP-ответ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => createImageResponse([1], 'text/xml')),
    )
    await expect(
      callHandler(handleFetchLayerTile, { url: 'https://tiles.example.com/1/0/0.png' }),
    ).resolves.toEqual({ ok: false })

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => createImageResponse([1], 'image/png', false)),
    )
    await expect(
      callHandler(handleFetchLayerTile, { url: 'https://tiles.example.com/1/0/0.png' }),
    ).resolves.toEqual({ ok: false })
  })

  it('отклоняет отправителя не из редактора и попапа', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const response = await callHandler(
      handleFetchLayerTile,
      { url: 'https://tiles.example.com/1/0/0.png' },
      { id: EXTENSION_ID, tab: { id: 1, url: 'https://example.com/' } },
    )

    expect(fetchMock).not.toHaveBeenCalled()
    expect(response).toEqual({ ok: false })
  })
})

const panelSender = {
  id: EXTENSION_ID,
  url: 'chrome-extension://test-extension-id/layers.html',
}

const nspdSearchPayload = () => {
  const ring = [
    [37.6, 55.75],
    [37.61, 55.75],
    [37.61, 55.76],
    [37.6, 55.75],
  ].map(([lon, lat]) => wgs84ToMercator(lon as number, lat as number))
  return {
    data: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 107887486,
          geometry: { type: 'Polygon', coordinates: [ring] },
          properties: {
            category: 36368,
            categoryName: 'Земельные участки ЕГРН',
            options: {
              cad_number: '77:01:0001076:2948',
              cad_num: '77:01:0001076:2948',
              readable_address: 'Москва, Тверская ул',
            },
          },
        },
      ],
    },
  }
}

describe('handleSearchNspdCadastral', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('ищет объект в НСПД при выданном разрешении и возвращает контур', async () => {
    permissionsMock.grant('https://nspd.gov.ru/*')
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => nspdSearchPayload(),
    }))
    vi.stubGlobal('fetch', fetchMock)

    const response = (await callHandler(
      handleSearchNspdCadastral,
      { query: '77:01:0001076:2948' },
      panelSender,
    )) as { ok: boolean; result?: { cadNumber: string; geometry: { paths: unknown[] } } }

    expect(fetchMock).toHaveBeenCalledWith(
      'https://nspd.gov.ru/api/geoportal/v2/search/geoportal?query=77%3A01%3A0001076%3A2948&thematicSearchId=1',
      expect.objectContaining({
        credentials: 'omit',
        referrer: 'https://nspd.gov.ru/map?thematic=PKK',
        referrerPolicy: 'unsafe-url',
      }),
    )
    expect(response.ok).toBe(true)
    expect(response.result?.cadNumber).toBe('77:01:0001076:2948')
    expect(response.result?.geometry.paths).toHaveLength(1)
  })

  it('не ходит в сеть без разрешения на НСПД', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      callHandler(handleSearchNspdCadastral, { query: '77:01:0001076:2948' }, panelSender),
    ).resolves.toEqual({ ok: false, error: 'PERMISSION_REQUIRED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('возвращает INVALID_NUMBER для некорректного номера', async () => {
    permissionsMock.grant('https://nspd.gov.ru/*')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      callHandler(handleSearchNspdCadastral, { query: 'Тверская' }, panelSender),
    ).resolves.toEqual({ ok: false, error: 'INVALID_NUMBER' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('отклоняет отправителя не из попапа', async () => {
    permissionsMock.grant('https://nspd.gov.ru/*')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      callHandler(handleSearchNspdCadastral, { query: '77:01:0001076:2948' }),
    ).resolves.toEqual({ ok: false, error: 'FAILED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
