// @vitest-environment happy-dom

import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { SelectedFileEntry } from '@/hooks/usePolygonSelection'
import { useUploadPreview } from '@/hooks/useUploadPreview'
import { getPreviewConversion, setPreviewConversion } from '@/lib/upload_preview_cache'

const makeEntry = (id: string, file: File): SelectedFileEntry => ({
  id,
  file,
  error: null,
})

const geojsonFile = (name: string, features: unknown[]): File =>
  new File([JSON.stringify({ type: 'FeatureCollection', features })], name, {
    type: 'application/geo+json',
  })

const pointFeature = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [37.6, 55.7] },
  properties: { name: 'Точка' },
}

describe('useUploadPreview', () => {
  it('конвертирует файл локально, кэширует результат и строит сводку', async () => {
    const file = geojsonFile('point.geojson', [pointFeature])
    const { result } = renderHook(({ files }) => useUploadPreview(files), {
      initialProps: { files: [makeEntry('1', file)] },
    })

    await waitFor(() => expect(result.current.previews['1']?.status).toBe('ready'))

    expect(getPreviewConversion(file)).toBeDefined()
    const preview = result.current.previews['1']
    if (preview?.status !== 'ready') throw new Error('предпросмотр не готов')
    expect(preview.summary).toMatchObject({
      objectCount: 1,
      vertexCount: 1,
    })
  })

  it('использует готовый результат из кэша и не читает файл повторно', async () => {
    const arrayBuffer = vi.fn(async () => {
      throw new Error('файл не должен читаться повторно')
    })
    const file = { name: 'cached.geojson', arrayBuffer } as unknown as File
    setPreviewConversion(file, {
      paths: { object: [[37.6, 55.7]] },
      points: { object: { coords: [37.6, 55.7], desc: 'Кэш' } },
      metadata: [],
      ignoredAttributes: { source: 1 },
    })
    const { result } = renderHook(({ files }) => useUploadPreview(files), {
      initialProps: { files: [makeEntry('1', file)] },
    })

    await waitFor(() => expect(result.current.previews['1']?.status).toBe('ready'))

    expect(arrayBuffer).not.toHaveBeenCalled()
    const preview = result.current.previews['1']
    if (preview?.status !== 'ready') throw new Error('предпросмотр не готов')
    expect(preview.summary.ignoredAttributes).toEqual([{ key: 'source', count: 1 }])
  })

  it('показывает ошибку разбора для невалидного файла', async () => {
    const file = new File(['not a geojson'], 'broken.geojson', { type: 'application/geo+json' })
    const { result } = renderHook(({ files }) => useUploadPreview(files), {
      initialProps: { files: [makeEntry('1', file)] },
    })

    await waitFor(() => expect(result.current.previews['1']?.status).toBe('error'))

    const preview = result.current.previews['1']
    expect(preview?.status === 'error' ? preview.message.length : 0).toBeGreaterThan(0)
  })

  it('не пересчитывает уже готовый файл при добавлении нового', async () => {
    const arrayBuffer = vi.fn(async () =>
      new TextEncoder()
        .encode(
          JSON.stringify({
            type: 'FeatureCollection',
            features: [pointFeature],
          }),
        )
        .buffer.slice(0),
    )
    const firstFile = { name: 'first.geojson', arrayBuffer } as unknown as File
    const secondFile = geojsonFile('second.geojson', [pointFeature])
    const firstEntry = makeEntry('1', firstFile)
    const { result, rerender } = renderHook(({ files }) => useUploadPreview(files), {
      initialProps: { files: [firstEntry] },
    })
    await waitFor(() => expect(result.current.previews['1']?.status).toBe('ready'))

    rerender({ files: [firstEntry, makeEntry('2', secondFile)] })
    await waitFor(() => expect(result.current.previews['2']?.status).toBe('ready'))

    expect(arrayBuffer).toHaveBeenCalledTimes(1)
    expect(result.current.previews['1']?.status).toBe('ready')
    expect(result.current.previews['2']?.status).toBe('ready')
  })

  it('убирает предпросмотр при удалении файла', async () => {
    const file = geojsonFile('point.geojson', [pointFeature])
    const { result, rerender } = renderHook(({ files }) => useUploadPreview(files), {
      initialProps: { files: [makeEntry('1', file)] },
    })
    await waitFor(() => expect(result.current.previews['1']?.status).toBe('ready'))

    rerender({ files: [] })

    await waitFor(() => expect(result.current.previews).toEqual({}))
  })
})
