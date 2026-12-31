import { describe, expect, it, vi } from 'vitest'
import { BatchHttpError, CsrfTokenRejectedError, RateLimitedError } from '@/lib/nmaps_batch'
import { loadExportObject } from '@/lib/object_export/source'

const line = {
  type: 'LineString',
  coordinates: [
    [37.6, 55.7],
    [37.7, 55.8],
  ],
}

describe('object_export: загрузка объекта редактора', () => {
  it('запрашивает объект через editor/getGeoObject и собирает геометрию вложенных частей', async () => {
    const transport = vi.fn(async () => [
      {
        data: {
          geoObject: {
            id: '120112714',
            title: '{{categories:vegetation_fc}}',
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
            slaves: {
              contour: {
                geoObjects: [
                  {
                    id: '120112715',
                    categoryId: 'vegetation_el',
                    title: '{{attr-values:vegetation-ft_type_id__401}}',
                    geometry: line,
                  },
                ],
              },
            },
          },
        },
      },
    ])

    const result = await loadExportObject({
      objectId: '120112714',
      title: 'Растительность',
      deps: { getToken: () => 'token', transport: transport as never },
    })

    expect(transport).toHaveBeenCalledWith(
      [expect.objectContaining({ method: 'editor/getGeoObject' })],
      'token',
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.object.title).toBe('Растительность')
    expect(result.object.features).toHaveLength(2)
    expect(result.object.features.map((feature) => feature.geometry.type)).toEqual([
      'Polygon',
      'LineString',
    ])
    expect(result.object.features.map((feature) => feature.categoryId)).toEqual([
      'vegetation_fc',
      'vegetation_el',
    ])
    expect(result.object.features.map((feature) => feature.name)).toEqual([
      'Растительность',
      'Растительность',
    ])
  })

  it('догружает части, именует центр и внешние контуры, а внутренние оставляет без имени', async () => {
    const partLine = {
      type: 'LineString',
      coordinates: [
        [39.13, 44.79],
        [39.14, 44.8],
      ],
    }
    const transport = vi.fn(async (calls: Array<{ params: { id: string } }>) => {
      const ids = calls.map((call) => call.params.id)
      if (ids.includes('4163077709')) {
        return [
          {
            data: {
              geoObject: {
                id: '4163077709',
                title: 'Клочков лес',
                categoryId: 'vegetation',
                slaves: {
                  center: {
                    geoObjects: [
                      {
                        id: 'center',
                        categoryId: 'vegetation_cnt',
                        geometry: { type: 'Point', coordinates: [39.13, 44.81] },
                      },
                    ],
                  },
                  part: {
                    geoObjects: [
                      {
                        id: '4163077710',
                        categoryId: 'vegetation_fc',
                        title: '{{categories:vegetation_fc}}',
                      },
                      {
                        id: '4163077789',
                        categoryId: 'vegetation_fc',
                        title: '{{categories:vegetation_fc}}',
                      },
                    ],
                  },
                },
              },
            },
          },
        ]
      }
      return ids.map((id) => ({
        data: {
          geoObject: {
            id,
            categoryId: 'vegetation_fc',
            title: '{{categories:vegetation_fc}}',
            attrs: id === '4163077789' ? { 'vegetation_fc:is_interior': true } : undefined,
            slaves: {
              part: {
                geoObjects: [
                  {
                    id: `${id}-line`,
                    categoryId: 'vegetation_el',
                    title: 'Клочков лес ({{attr-values:vegetation-ft_type_id__401}})',
                    geometry: partLine,
                  },
                ],
              },
            },
          },
        },
      }))
    })

    const result = await loadExportObject({
      objectId: '4163077709',
      deps: { getToken: () => 'token', transport: transport as never },
    })

    expect(transport).toHaveBeenCalledTimes(2)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.object.features).toHaveLength(3)
    expect(result.object.features.map((feature) => feature.geometry.type)).toEqual([
      'Point',
      'LineString',
      'LineString',
    ])
    expect(result.object.features.map((feature) => feature.name)).toEqual([
      'Клочков лес',
      'Клочков лес',
      null,
    ])
    expect(result.object.features.map((feature) => feature.categoryId)).toEqual([
      'vegetation_cnt',
      'vegetation_el',
      'vegetation_el',
    ])
  })

  it('у контейнера без своей геометрии берёт геометрию вложенной части', async () => {
    const result = await loadExportObject({
      objectId: '1',
      title: 'Контейнер',
      deps: {
        getToken: () => 'token',
        transport: (async () => [
          {
            data: {
              geoObject: {
                id: '1',
                title: 'Контейнер',
                categoryId: 'container',
                slaves: { part: { geoObjects: [{ id: '2', geometry: line }] } },
              },
            },
          },
        ]) as never,
      },
    })

    expect(result).toEqual({
      ok: true,
      object: {
        id: '1',
        title: 'Контейнер',
        features: [{ name: 'Контейнер', categoryId: 'container', geometry: line }],
      },
    })
  })

  it('догружает больше 10 частей несколькими batch-запросами', async () => {
    const stubIds = Array.from({ length: 12 }, (_, index) => String(index + 2))
    const hydrateSizes: number[] = []
    const transport = vi.fn(async (calls: Array<{ params: { id: string } }>) => {
      if (calls.length === 1 && calls[0]?.params.id === '1') {
        return [
          {
            data: {
              geoObject: {
                id: '1',
                title: 'Геоглиф',
                slaves: {
                  part: {
                    geoObjects: stubIds.map((id) => ({
                      id,
                      categoryId: 'vegetation_fc',
                      title: '{{categories:vegetation_fc}}',
                    })),
                  },
                },
              },
            },
          },
        ]
      }
      hydrateSizes.push(calls.length)
      return calls.map((call) => ({
        data: {
          geoObject: {
            id: call.params.id,
            categoryId: 'vegetation_fc',
            geometry: line,
          },
        },
      }))
    })

    const result = await loadExportObject({
      objectId: '1',
      deps: { getToken: () => 'token', transport: transport as never },
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(hydrateSizes).toEqual([10, 2])
    expect(result.object.features).toHaveLength(12)
  })

  it('не ходит в метаданные частей: commit id и masters не догружаются как объекты', async () => {
    const otherGeometry = {
      type: 'Point',
      coordinates: [37.41, 44.9],
    }
    const transport = vi.fn(async (calls: Array<{ params: { id: string } }>) => {
      const ids = calls.map((call) => call.params.id)
      if (ids.includes('1')) {
        return [
          {
            data: {
              geoObject: {
                id: '1',
                title: 'Геоглиф',
                slaves: {
                  part: { geoObjects: [{ id: '2', title: '{{categories:vegetation_fc}}' }] },
                },
              },
            },
          },
        ]
      }
      if (ids.includes('2')) {
        return [
          {
            data: {
              geoObject: {
                id: '2',
                categoryId: 'vegetation_fc',
                geometry: line,
                // Идентификатор коммита может совпасть с id чужого объекта.
                recentCommit: { id: '55881878', action: 'object-created' },
                firstCommit: { id: '55881879', action: 'object-created' },
                masters: {
                  part: { geoObjects: [{ id: '3', geometry: otherGeometry }] },
                },
              },
            },
          },
        ]
      }
      return ids.map((id) => ({
        data: {
          geoObject: {
            id,
            categoryId: 'addr',
            geometry: otherGeometry,
          },
        },
      }))
    })

    const result = await loadExportObject({
      objectId: '1',
      deps: { getToken: () => 'token', transport: transport as never },
    })

    expect(transport).toHaveBeenCalledTimes(2)
    expect(transport.mock.calls.map(([calls]) => calls.map((call) => call.params.id))).toEqual([
      ['1'],
      ['2'],
    ])
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.object.features).toHaveLength(1)
    expect(result.object.features[0]?.geometry).toEqual(line)
  })

  it('если кроме центра геометрии нет, экспортирует центр', async () => {
    const result = await loadExportObject({
      objectId: '1',
      deps: {
        getToken: () => 'token',
        transport: (async () => [
          {
            data: {
              geoObject: {
                id: '1',
                title: 'Точка',
                slaves: {
                  center: {
                    geoObjects: [
                      { id: '2', geometry: { type: 'Point', coordinates: [37.5, 55.5] } },
                    ],
                  },
                },
              },
            },
          },
        ]) as never,
      },
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.object.features).toHaveLength(1)
    expect(result.object.features[0]?.geometry).toEqual({
      type: 'Point',
      coordinates: [37.5, 55.5],
    })
  })

  it('дедуплицирует объект, который в slaves.diff встречается дважды', async () => {
    const result = await loadExportObject({
      objectId: '1',
      deps: {
        getToken: () => 'token',
        transport: (async () => [
          {
            data: {
              geoObject: {
                id: '1',
                title: 'Контур',
                slaves: {
                  part: {
                    diff: {
                      added: [{ id: '2', geometry: line }],
                      changed: [{ id: '2', geometry: line }],
                    },
                  },
                },
              },
            },
          },
        ]) as never,
      },
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.object.features).toHaveLength(1)
  })

  it('пропускает геометрию с битыми координатами', async () => {
    const result = await loadExportObject({
      objectId: '1',
      deps: {
        getToken: () => 'token',
        transport: (async () => [
          {
            data: {
              geoObject: {
                id: '1',
                geometry: { type: 'Point', coordinates: [Number.NaN, 55] },
                slaves: { part: { geoObjects: [{ id: '2', geometry: line }] } },
              },
            },
          },
        ]) as never,
      },
    })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.object.features).toHaveLength(1)
    expect(result.object.features[0]?.geometry.type).toBe('LineString')
  })

  it('сообщает NOT_FOUND, если сервер вернул ошибку отсутствия объекта', async () => {
    const result = await loadExportObject({
      objectId: '1',
      deps: {
        getToken: () => 'token',
        transport: (async () => [{ error: { type: 'ERR_MISSING_OBJECT' } }]) as never,
      },
    })

    expect(result).toEqual({
      ok: false,
      code: 'NOT_FOUND',
      message: 'ERR_MISSING_OBJECT',
    })
  })

  it('сообщает FAILED с текстом ошибки API', async () => {
    const result = await loadExportObject({
      objectId: '1',
      deps: {
        getToken: () => 'token',
        transport: (async () => [{ error: { type: 'ERR_INTERNAL', message: 'boom' } }]) as never,
      },
    })

    expect(result).toEqual({ ok: false, code: 'FAILED', message: 'boom' })
  })

  it('сообщает NO_GEOMETRY, если у объекта нет валидной геометрии', async () => {
    const result = await loadExportObject({
      objectId: '1',
      deps: {
        getToken: () => 'token',
        transport: (async () => [{ data: { geoObject: { id: '1' } } }]) as never,
      },
    })

    expect(result).toEqual({
      ok: false,
      code: 'NO_GEOMETRY',
      message: 'Object has no valid geometry',
    })
  })

  it('различает сетевую ошибку, отказ CSRF и HTTP-ошибку', async () => {
    const run = (error: Error) =>
      loadExportObject({
        objectId: '1',
        deps: {
          getToken: () => 'token',
          transport: (async () => {
            throw error
          }) as never,
        },
      })

    await expect(run(new Error('network'))).resolves.toEqual({
      ok: false,
      code: 'NETWORK',
      message: 'network',
    })
    await expect(run(new CsrfTokenRejectedError())).resolves.toEqual({
      ok: false,
      code: 'CSRF_REJECTED',
      message: 'CSRF token rejected',
    })
    await expect(run(new BatchHttpError(500))).resolves.toEqual({
      ok: false,
      code: 'HTTP_ERROR',
      message: 'batch failed: HTTP 500',
    })
    await expect(run(new RateLimitedError(1000))).resolves.toEqual({
      ok: false,
      code: 'HTTP_ERROR',
      message: 'batch rate limited',
    })
  })

  it('сообщает NO_TOKEN, если CSRF-токен так и не появился', async () => {
    const result = await loadExportObject({
      objectId: '1',
      deps: {
        waitForToken: async () => '',
        transport: vi.fn() as never,
      },
    })

    expect(result).toEqual({
      ok: false,
      code: 'NO_TOKEN',
      message: 'CSRF token is not available',
    })
  })
})
