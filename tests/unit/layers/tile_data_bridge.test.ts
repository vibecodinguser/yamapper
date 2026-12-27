import { describe, expect, it, vi } from 'vitest'
import { TileDataBridge } from '@/lib/layers/render/tile_data_bridge'

describe('TileDataBridge', () => {
  it('сопоставляет ответ с запросом и кэширует data URL', async () => {
    const requests: { requestId: string; url: string }[] = []
    const bridge = new TileDataBridge((requestId, url) => {
      requests.push({ requestId, url })
    })
    const url = 'https://tiles.example.com/13/4982/2945.png'

    const promise = bridge.load(url)
    expect(requests).toHaveLength(1)
    expect(requests[0]?.url).toBe(url)

    const dataUrl = 'data:image/png;base64,AQID'
    bridge.handleResponse({ requestId: requests[0]?.requestId ?? '', ok: true, dataUrl })
    await expect(promise).resolves.toBe(dataUrl)

    await expect(bridge.load(url)).resolves.toBe(dataUrl)
    expect(requests).toHaveLength(1)
    bridge.destroy()
  })

  it('отклоняет запрос при ошибке загрузки и игнорирует чужой id', async () => {
    const requests: { requestId: string; url: string }[] = []
    const bridge = new TileDataBridge((requestId, url) => {
      requests.push({ requestId, url })
    })
    const promise = bridge.load('https://tiles.example.com/1/0/0.png')
    bridge.handleResponse({ requestId: 'unknown', ok: true, dataUrl: 'data:image/png;base64,AA==' })
    bridge.handleResponse({ requestId: requests[0]?.requestId ?? '', ok: false })

    await expect(promise).rejects.toThrow()
    bridge.destroy()
  })

  it('отклоняет незавершённые запросы при остановке', async () => {
    const bridge = new TileDataBridge(vi.fn())
    const promise = bridge.load('https://tiles.example.com/1/0/0.png')
    bridge.destroy()
    await expect(promise).rejects.toThrow()
  })
})
