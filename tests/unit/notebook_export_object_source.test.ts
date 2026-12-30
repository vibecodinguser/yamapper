import { describe, expect, it, vi } from 'vitest'
import { loadNotebookExportObject } from '@/lib/notebook_export/object_source'

describe('notebook_export: загрузка объекта редактора', () => {
  it('запрашивает объект через editor/getGeoObject и собирает геометрию вложенных частей', async () => {
    const transport = vi.fn(async () => [
      {
        data: {
          geoObject: {
            id: '120112714',
            title: 'Растительность',
            slaves: {
              contour: {
                geoObjects: [
                  {
                    id: '120112715',
                    categoryId: 'vegetation_fc',
                    geometry: {
                      type: 'Polygon',
                      coordinates: [
                        [
                          [37.6, 55.7],
                          [37.7, 55.7],
                          [37.7, 55.8],
                          [37.6, 55.7],
                        ],
                      ],
                    },
                  },
                ],
              },
            },
          },
        },
      },
    ])

    const result = await loadNotebookExportObject({
      objectId: '120112714',
      title: 'Растительность',
      deps: { getToken: () => 'token', transport: transport as never },
    })

    expect(transport).toHaveBeenCalledWith(
      [expect.objectContaining({ method: 'editor/getGeoObject' })],
      'token',
    )
    expect(result).toEqual({
      ok: true,
      object: {
        id: '120112714',
        title: 'Растительность',
        features: [
          {
            name: 'Растительность',
            geometry: expect.objectContaining({ type: 'Polygon' }),
          },
        ],
      },
    })
  })

  it('сообщает NOT_FOUND, если сервер вернул ошибку отсутствия объекта', async () => {
    const result = await loadNotebookExportObject({
      objectId: '1',
      deps: {
        getToken: () => 'token',
        transport: (async () => [{ error: { type: 'ERR_MISSING_OBJECT' } }]) as never,
      },
    })

    expect(result).toEqual({ ok: false, code: 'NOT_FOUND' })
  })

  it('сообщает FAILED при сетевой ошибке', async () => {
    const result = await loadNotebookExportObject({
      objectId: '1',
      deps: {
        getToken: () => 'token',
        transport: (async () => {
          throw new Error('network')
        }) as never,
      },
    })

    expect(result).toEqual({ ok: false, code: 'FAILED', message: 'network' })
  })

  it('возвращает FAILED, если CSRF-токен так и не появился', async () => {
    const result = await loadNotebookExportObject({
      objectId: '1',
      deps: {
        waitForToken: async () => '',
        transport: vi.fn() as never,
      },
    })

    expect(result).toEqual({ ok: false, code: 'FAILED' })
  })
})
