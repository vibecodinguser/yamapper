// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleFetchLayerTile } from '@/lib/background/layers_handlers'
import type { MessageHandler } from '@/lib/background/message_router'
import type { TileLayer } from '@/lib/layers/model'
import { setStoredLayersState } from '@/lib/layers/storage'
import { EXTENSION_ID, resetBrowserMocks } from '../../setup/browser_mock'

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
