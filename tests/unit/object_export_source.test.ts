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
