import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNmapOutputTemplate } from '@/lib/nmap_index'
import { MAX_INDEX_JSON_BYTES, uploadIndexJson } from '@/lib/yandex/disk_index_storage'

const headers = { Authorization: 'OAuth token' }
const folderPath = '/Приложения/yamapper/2026-12-27'

const jsonResponse = (status: number, body: unknown = {}): Response =>
  new Response(JSON.stringify(body), { status })

describe('disk_index_storage: атомарная запись index.json', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('загружает временный файл и переносит его поверх index.json', async () => {
    const requests: Array<{ method: string; url: string }> = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      requests.push({ method, url })

      if (url.includes('/resources?')) return jsonResponse(404)
      if (url.includes('/resources/upload')) {
        const path = new URL(url).searchParams.get('path')
        expect(path).toContain('.json.tmp')
        return jsonResponse(200, { href: 'https://uploader.disk.yandex.ru/temp' })
      }
      if (url === 'https://uploader.disk.yandex.ru/temp') return jsonResponse(201)
      if (url.includes('/resources/move')) return jsonResponse(201)
      throw new Error(`неожиданный запрос: ${method} ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    await uploadIndexJson({
      data: createNmapOutputTemplate(),
      folderPath,
      headers,
      minIntervalMs: 0,
    })

    const uploadRequest = requests.find((entry) => entry.url.includes('/resources/upload'))
    expect(uploadRequest).toBeDefined()
    const tempPath = new URL(uploadRequest?.url ?? '').searchParams.get('path') ?? ''
    expect(tempPath).toMatch(/\.json\.tmp$/)

    const moveRequest = requests.find((entry) => entry.url.includes('/resources/move'))
    expect(moveRequest?.method).toBe('POST')
    const moveParams = new URL(moveRequest?.url ?? '').searchParams
    expect(moveParams.get('from')).toBe(tempPath)
    expect(moveParams.get('path')).toBe(`${folderPath}/index.json`)
    expect(moveParams.get('overwrite')).toBe('true')
  })

  it('отклоняет слишком большой index.json до обращения к Диску', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      uploadIndexJson({
        data: createNmapOutputTemplate(),
        folderPath,
        headers,
        minIntervalMs: 0,
        maxBytes: 10,
      }),
    ).rejects.toThrow('index.json слишком большой')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(MAX_INDEX_JSON_BYTES).toBeGreaterThan(10)
  })
})
