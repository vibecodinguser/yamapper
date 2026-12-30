import { describe, expect, it, vi } from 'vitest'
import type { TranslateFn } from '@/lib/i18n'
import {
  executeUploadPipeline,
  type UploadPipelineDependencies,
} from '@/lib/upload_pipeline_service'
import { setPreviewConversion } from '@/lib/upload_preview_cache'

describe('UploadPipelineService (TDD)', () => {
  const dummyFile = {
    name: 'test.geojson',
    arrayBuffer: async () =>
      new TextEncoder().encode(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [37.6, 55.7] },
              properties: {},
            },
          ],
        }),
      ).buffer,
  } as unknown as File

  const mockTranslate: TranslateFn = (key: string, params?: Record<string, string | number>) => {
    if (params?.file) {
      return `${key}:${String(params.file)}`
    }
    return key
  }

  it('успешно проводит файл по всему пайплайну: auth -> convert -> upload -> reload', async () => {
    const progressSteps: number[] = []
    const mockDeps: UploadPipelineDependencies = {
      ensureAuth: vi.fn().mockResolvedValue({ ok: true }),
      uploadProcessedFiles: vi.fn().mockResolvedValue({
        ok: true,
        logs: [{ level: 'success', message: 'Загружено на карту' }],
      }),
      invalidateCache: vi.fn(),
      triggerReload: vi.fn().mockResolvedValue(undefined),
      getReloadPreference: vi.fn().mockResolvedValue(true),
      t: mockTranslate,
    }

    const result = await executeUploadPipeline({
      files: [dummyFile],
      rawDate: '20-10-2026',
      deps: mockDeps,
      onProgress: (p) => progressSteps.push(p),
    })

    expect(result.ok).toBe(true)
    expect(mockDeps.ensureAuth).toHaveBeenCalledTimes(1)
    expect(mockDeps.uploadProcessedFiles).toHaveBeenCalledTimes(1)
    expect(mockDeps.invalidateCache).toHaveBeenCalledTimes(1)
    expect(mockDeps.triggerReload).toHaveBeenCalledWith({ reloadAfterUpload: true, uploadOk: true })
    expect(progressSteps).toContain(100)
  })

  it('передаёт сводку партии из фоновой загрузки в результат пайплайна', async () => {
    const batch = {
      batchId: 'batch-1',
      date: '2026-10-20',
      files: ['test.geojson'],
      objectCount: 1,
      createdAt: 100,
    }
    const result = await executeUploadPipeline({
      files: [dummyFile],
      rawDate: '20-10-2026',
      deps: {
        ensureAuth: vi.fn().mockResolvedValue({ ok: true }),
        uploadProcessedFiles: vi.fn().mockResolvedValue({ ok: true, logs: [], batch }),
        invalidateCache: vi.fn(),
        triggerReload: vi.fn().mockResolvedValue(undefined),
        getReloadPreference: vi.fn().mockResolvedValue(false),
        t: mockTranslate,
      },
    })

    expect(result.batch).toEqual(batch)
  })

  it('конвертирует все выбранные файлы и отправляет их одной загрузкой', async () => {
    const secondFile = {
      ...dummyFile,
      name: 'second.geojson',
    } as File
    const uploadProcessedFiles = vi.fn().mockResolvedValue({ ok: true, logs: [] })
    const mockDeps: UploadPipelineDependencies = {
      ensureAuth: vi.fn().mockResolvedValue({ ok: true }),
      uploadProcessedFiles,
      invalidateCache: vi.fn(),
      triggerReload: vi.fn().mockResolvedValue(undefined),
      getReloadPreference: vi.fn().mockResolvedValue(false),
      t: mockTranslate,
    }
    const currentFiles: Array<string | null> = []

    const result = await executeUploadPipeline({
      files: [dummyFile, secondFile],
      rawDate: '20-10-2026',
      deps: mockDeps,
      onCurrentFileChange: (name) => currentFiles.push(name),
    })

    expect(result.ok).toBe(true)
    expect(currentFiles).toEqual(['test.geojson', 'second.geojson', null])
    expect(uploadProcessedFiles).toHaveBeenCalledOnce()
    const uploadInput = uploadProcessedFiles.mock.calls[0]?.[0] as {
      processed: Array<{ name: string }>
    }
    expect(uploadInput.processed.map((item) => item.name)).toEqual([
      'test.geojson',
      'second.geojson',
    ])
  })

  it('при частичном успехе загружает валидные файлы и возвращает результат по каждому', async () => {
    const unsupported = new File(['x'], 'notes.txt', { type: 'text/plain' })
    const uploadProcessedFiles = vi.fn().mockResolvedValue({ ok: true, logs: [] })
    const mockDeps: UploadPipelineDependencies = {
      ensureAuth: vi.fn().mockResolvedValue({ ok: true }),
      uploadProcessedFiles,
      invalidateCache: vi.fn(),
      triggerReload: vi.fn().mockResolvedValue(undefined),
      getReloadPreference: vi.fn().mockResolvedValue(false),
      t: mockTranslate,
    }

    const result = await executeUploadPipeline({
      files: [dummyFile, unsupported],
      rawDate: '20-10-2026',
      deps: mockDeps,
    })

    expect(result.ok).toBe(true)
    expect(result.status.level).toBe('success')
    expect(result.status.message).toBe('upload.partialComplete')
    expect(result.status.fileResults).toEqual([
      expect.objectContaining({ name: 'test.geojson', ok: true }),
      expect.objectContaining({ name: 'notes.txt', ok: false }),
    ])
    const uploadInput = uploadProcessedFiles.mock.calls[0]?.[0] as {
      processed: Array<{ name: string }>
    }
    expect(uploadInput.processed.map((item) => item.name)).toEqual(['test.geojson'])
  })

  it('переиспользует результат предпросмотра и не читает файл повторно', async () => {
    const cachedResult = {
      paths: { object: [[37.6, 55.7]] },
      points: { object: { coords: [37.6, 55.7] as [number, number], desc: 'Из кэша' } },
      metadata: [],
    }
    const arrayBuffer = vi.fn(async () => {
      throw new Error('файл не должен читаться повторно')
    })
    const cachedFile = { name: 'cached.geojson', arrayBuffer } as unknown as File
    setPreviewConversion(cachedFile, cachedResult)
    const uploadProcessedFiles = vi.fn().mockResolvedValue({ ok: true, logs: [] })
    const mockDeps: UploadPipelineDependencies = {
      ensureAuth: vi.fn().mockResolvedValue({ ok: true }),
      uploadProcessedFiles,
      invalidateCache: vi.fn(),
      triggerReload: vi.fn().mockResolvedValue(undefined),
      getReloadPreference: vi.fn().mockResolvedValue(false),
      t: mockTranslate,
    }

    const result = await executeUploadPipeline({
      files: [cachedFile],
      rawDate: '20-10-2026',
      deps: mockDeps,
    })

    expect(result.ok).toBe(true)
    expect(arrayBuffer).not.toHaveBeenCalled()
    const uploadInput = uploadProcessedFiles.mock.calls[0]?.[0] as {
      processed: Array<{ result: unknown }>
    }
    expect(uploadInput.processed[0]?.result).toBe(cachedResult)
  })

  it('останавливается при отмене до начала конвертации', async () => {
    const controller = new AbortController()
    controller.abort()
    const mockDeps: UploadPipelineDependencies = {
      ensureAuth: vi.fn(),
      uploadProcessedFiles: vi.fn(),
      invalidateCache: vi.fn(),
      triggerReload: vi.fn(),
      getReloadPreference: vi.fn(),
      t: mockTranslate,
    }

    const result = await executeUploadPipeline({
      files: [dummyFile],
      rawDate: '20-10-2026',
      signal: controller.signal,
      deps: mockDeps,
    })

    expect(result.ok).toBe(false)
    expect(result.status).toEqual({ level: 'info', message: 'upload.cancelled' })
    expect(mockDeps.ensureAuth).not.toHaveBeenCalled()
    expect(mockDeps.uploadProcessedFiles).not.toHaveBeenCalled()
  })

  it('возвращает ошибку, если дата имеет невалидный формат, не запуская конвертацию', async () => {
    const mockDeps: UploadPipelineDependencies = {
      ensureAuth: vi.fn(),
      uploadProcessedFiles: vi.fn(),
      invalidateCache: vi.fn(),
      triggerReload: vi.fn(),
      getReloadPreference: vi.fn(),
      t: mockTranslate,
    }

    const result = await executeUploadPipeline({
      files: [dummyFile],
      rawDate: 'invalid-date-format',
      deps: mockDeps,
    })

    expect(result.ok).toBe(false)
    expect(mockDeps.ensureAuth).not.toHaveBeenCalled()
    expect(mockDeps.uploadProcessedFiles).not.toHaveBeenCalled()
  })

  it('возвращает ошибку авторизации, если ensureAuth вернул false', async () => {
    const mockDeps: UploadPipelineDependencies = {
      ensureAuth: vi.fn().mockResolvedValue({ ok: false, message: 'Нужна авторизация' }),
      uploadProcessedFiles: vi.fn(),
      invalidateCache: vi.fn(),
      triggerReload: vi.fn(),
      getReloadPreference: vi.fn(),
      t: mockTranslate,
    }

    const result = await executeUploadPipeline({
      files: [dummyFile],
      rawDate: '',
      deps: mockDeps,
    })

    expect(result.ok).toBe(false)
    expect(result.status.message).toBe('Нужна авторизация')
    expect(mockDeps.uploadProcessedFiles).not.toHaveBeenCalled()
  })

  it('не отправляет на загрузку файл, все объекты которого нельзя разбить без новых точек', async () => {
    const ring: number[][] = []
    for (let index = 0; index < 600; index += 1) {
      const angle = (2 * Math.PI * index) / 600
      ring.push([
        Number((37.6 + Math.cos(angle) * 0.1).toFixed(8)),
        Number((55.7 + Math.sin(angle) * 0.1).toFixed(8)),
      ])
    }
    ring.push([...ring[0]])
    ring[10] = [...(ring[300] ?? ring[10])]
    const blockedFile = {
      name: 'broken.geojson',
      arrayBuffer: async () =>
        new TextEncoder().encode(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: { type: 'Polygon', coordinates: [ring] },
                properties: { name: 'Битый контур' },
              },
            ],
          }),
        ).buffer,
    } as unknown as File
    const uploadProcessedFiles = vi.fn().mockResolvedValue({ ok: true, logs: [] })
    const mockDeps: UploadPipelineDependencies = {
      ensureAuth: vi.fn().mockResolvedValue({ ok: true }),
      uploadProcessedFiles,
      invalidateCache: vi.fn(),
      triggerReload: vi.fn().mockResolvedValue(undefined),
      getReloadPreference: vi.fn().mockResolvedValue(false),
      t: mockTranslate,
    }

    const result = await executeUploadPipeline({
      files: [blockedFile],
      rawDate: '20-10-2026',
      deps: mockDeps,
    })

    expect(result.ok).toBe(false)
    expect(uploadProcessedFiles).not.toHaveBeenCalled()
    expect(result.status.fileResults?.[0]?.message).toBe(
      'broken.geojson: upload.geometryBlockedAll',
    )
  })

  it('прокидывает geometrySummary и appendedToExistingDate в статус успешной загрузки', async () => {
    const longCoords = Array.from({ length: 501 }, (_, index) => [37 + index * 0.0001, 55])
    const longFile = {
      name: 'long.geojson',
      arrayBuffer: async () =>
        new TextEncoder().encode(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: { type: 'LineString', coordinates: longCoords },
                properties: { name: 'Длинная линия' },
              },
            ],
          }),
        ).buffer,
    } as unknown as File

    const result = await executeUploadPipeline({
      files: [longFile],
      rawDate: '20-10-2026',
      deps: {
        ensureAuth: vi.fn().mockResolvedValue({ ok: true }),
        uploadProcessedFiles: vi.fn().mockResolvedValue({
          ok: true,
          logs: [],
          appendedToExistingDate: true,
        }),
        invalidateCache: vi.fn(),
        triggerReload: vi.fn().mockResolvedValue(undefined),
        getReloadPreference: vi.fn().mockResolvedValue(false),
        t: mockTranslate,
      },
    })

    expect(result.ok).toBe(true)
    expect(result.status.appendedToExistingDate).toBe(true)
    expect(result.status.geometrySummary).toEqual({ splitCount: 1, blockedCount: 0 })
  })

  it('сохраняет код ошибки авторизации в итоговом статусе', async () => {
    const result = await executeUploadPipeline({
      files: [dummyFile],
      rawDate: '20-10-2026',
      deps: {
        ensureAuth: vi.fn().mockResolvedValue({
          ok: false,
          message: 'Нет прав',
          code: 'PERMISSION_REQUIRED',
        }),
        uploadProcessedFiles: vi.fn(),
        invalidateCache: vi.fn(),
        triggerReload: vi.fn().mockResolvedValue(undefined),
        getReloadPreference: vi.fn().mockResolvedValue(false),
        t: mockTranslate,
      },
    })

    expect(result.ok).toBe(false)
    expect(result.status.code).toBe('PERMISSION_REQUIRED')
  })
})
