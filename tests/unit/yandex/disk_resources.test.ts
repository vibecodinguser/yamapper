import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  deleteDiskResource,
  diskResourceExists,
  listDiskFolder,
  moveDiskResource,
} from '@/lib/yandex/disk_resources'

const jsonResponse = (status: number, body: unknown = {}): Response =>
  new Response(JSON.stringify(body), { status })

describe('yandex: ресурсы Диска', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('проверяет существование ресурса по логическому пути', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { type: 'dir' }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await diskResourceExists({ logicalPath: 'Приложения/yamapper', token: 't' })).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(new URL(url).searchParams.get('path')).toBe('/Приложения/yamapper')
    expect((init.headers as Record<string, string>).Authorization).toBe('OAuth t')
  })

  it('считает отсутствующий ресурс несуществующим', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(404, { error: 'DiskNotFoundError' })),
    )

    expect(await diskResourceExists({ logicalPath: 'нет/такой', token: 't' })).toBe(false)
  })

  it('переносит папку на новое место', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(201))
    vi.stubGlobal('fetch', fetchMock)

    await moveDiskResource({
      from: 'Приложения/Блокнот/notes',
      to: 'Приложения/yamapper/notes',
      token: 't',
    })

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const params = new URL(url).searchParams
    expect(init.method).toBe('POST')
    expect(url).toContain('/move?')
    expect(params.get('from')).toBe('/Приложения/Блокнот/notes')
    expect(params.get('path')).toBe('/Приложения/yamapper/notes')
    expect(params.get('overwrite')).toBe('false')
  })

  it('сообщает об ошибке переноса', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(409, { error: 'DiskResourceAlreadyExistsError' })),
    )

    await expect(moveDiskResource({ from: 'a', to: 'b', token: 't' })).rejects.toThrow(
      'Не удалось перенести',
    )
  })

  it('отдельно сообщает об истёкшей сессии', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(401)),
    )

    await expect(moveDiskResource({ from: 'a', to: 'b', token: 't' })).rejects.toThrow(
      'сессия недействительна',
    )
  })

  it('читает папку по страницам и нормализует пути элементов', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(200, {
          _embedded: {
            total: 2,
            items: [
              {
                name: '2026-12-26',
                path: '/Приложения/yamapper/backups/2026-12-26',
                type: 'dir',
                created: '2026-12-26T10:00:00Z',
              },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          _embedded: {
            total: 2,
            items: [
              {
                name: 'batch.json',
                path: 'disk:/Приложения/yamapper/backups/2026-12-26/batch.json',
                type: 'file',
                created: '2026-12-26T11:00:00Z',
              },
            ],
          },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)

    const items = await listDiskFolder({
      logicalPath: 'Приложения/yamapper/backups',
      token: 't',
    })

    expect(items).toEqual([
      {
        name: '2026-12-26',
        path: 'Приложения/yamapper/backups/2026-12-26',
        type: 'dir',
        created: '2026-12-26T10:00:00Z',
        modified: undefined,
      },
      {
        name: 'batch.json',
        path: 'Приложения/yamapper/backups/2026-12-26/batch.json',
        type: 'file',
        created: '2026-12-26T11:00:00Z',
        modified: undefined,
      },
    ])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const firstUrl = fetchMock.mock.calls[0]?.[0] as string
    expect(new URL(firstUrl).searchParams.get('offset')).toBe('0')
    const secondUrl = fetchMock.mock.calls[1]?.[0] as string
    expect(new URL(secondUrl).searchParams.get('offset')).toBe('1')
  })

  it('возвращает пустой список, если папки нет', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(404, { error: 'DiskNotFoundError' })),
    )

    expect(await listDiskFolder({ logicalPath: 'нет/папки', token: 't' })).toEqual([])
  })

  it('удаляет файл навсегда и считает отсутствующий уже удалённым', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(
      await deleteDiskResource({
        logicalPath: 'Приложения/yamapper/backups/2026-12-26/batch.json',
        token: 't',
      }),
    ).toBe(true)

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const params = new URL(url).searchParams
    expect(init.method).toBe('DELETE')
    expect(params.get('path')).toBe('/Приложения/yamapper/backups/2026-12-26/batch.json')
    expect(params.get('permanently')).toBe('true')

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(404, { error: 'DiskNotFoundError' })),
    )
    expect(
      await deleteDiskResource({
        logicalPath: 'Приложения/yamapper/backups/2026-12-26/batch.json',
        token: 't',
      }),
    ).toBe(false)
  })
})
