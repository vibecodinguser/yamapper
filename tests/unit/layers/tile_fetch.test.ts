import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchTileAsDataUrl } from '@/lib/layers/tile_fetch'

const createResponse = (
  bytes: number[] = [1, 2, 3],
  contentType = 'image/png',
  options: { ok?: boolean; blocked?: boolean } = {},
): unknown => ({
  ok: options.ok ?? true,
  headers: {
    get: (name: string) => {
      const header = name.toLowerCase()
      if (header === 'content-type') return contentType
      if (header === 'x-blocked') return options.blocked ? 'Access denied' : null
      return null
    },
  },
  arrayBuffer: async () => new Uint8Array(bytes).buffer,
})

const expectedDataUrl = (bytes: number[], contentType = 'image/png'): string =>
  `data:${contentType};base64,${btoa(String.fromCharCode(...bytes))}`

describe('fetchTileAsDataUrl', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('скачивает тайл с Referer страницы и возвращает data URL', async () => {
    const fetchMock = vi.fn(async () => createResponse([1, 2, 3], 'image/png'))
    vi.stubGlobal('fetch', fetchMock)
    const url = 'https://tile.openstreetmap.org/16/39855/23563.png'

    await expect(fetchTileAsDataUrl(url)).resolves.toBe(expectedDataUrl([1, 2, 3]))

    expect(fetchMock).toHaveBeenCalledWith(
      url,
      expect.objectContaining({
        credentials: 'omit',
        referrerPolicy: 'strict-origin-when-cross-origin',
      }),
    )
  })

  it('позволяет задать referrerPolicy для запасного пути через background', async () => {
    const fetchMock = vi.fn(async () => createResponse())
    vi.stubGlobal('fetch', fetchMock)

    await fetchTileAsDataUrl('https://tiles.example.com/1/0/0.png', {
      referrerPolicy: 'no-referrer',
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://tiles.example.com/1/0/0.png',
      expect.objectContaining({ referrerPolicy: 'no-referrer' }),
    )
  })

  it('отклоняет не-картинку, ошибку HTTP и заблокированный тайл', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => createResponse([1], 'text/html')),
    )
    await expect(fetchTileAsDataUrl('https://tiles.example.com/1/0/0.png')).rejects.toThrow()

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => createResponse([1], 'image/png', { ok: false })),
    )
    await expect(fetchTileAsDataUrl('https://tiles.example.com/1/0/0.png')).rejects.toThrow()

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => createResponse([1], 'image/png', { blocked: true })),
    )
    await expect(
      fetchTileAsDataUrl('https://tile.openstreetmap.org/16/39855/23563.png'),
    ).rejects.toThrow()
  })
})
