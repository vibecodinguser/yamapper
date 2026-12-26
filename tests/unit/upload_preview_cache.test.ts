import { describe, expect, it, vi } from 'vitest'
import {
  getPreviewConversion,
  loadPreviewConversion,
  setPreviewConversion,
} from '@/lib/upload_preview_cache'

const geojsonBuffer = (): ArrayBuffer =>
  new TextEncoder().encode(
    JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [37.6, 55.7] },
          properties: { name: 'Точка' },
        },
      ],
    }),
  ).buffer

describe('upload_preview_cache', () => {
  it('конвертирует один File один раз даже при одновременных запросах', async () => {
    const arrayBuffer = vi.fn(async () => geojsonBuffer())
    const file = { name: 'point.geojson', arrayBuffer } as unknown as File

    const [first, second] = await Promise.all([
      loadPreviewConversion(file),
      loadPreviewConversion(file),
    ])
    const third = await loadPreviewConversion(file)

    expect(arrayBuffer).toHaveBeenCalledTimes(1)
    expect(first.ok).toBe(true)
    if (first.ok && second.ok && third.ok) {
      expect(second.value).toBe(first.value)
      expect(third.value).toBe(first.value)
      expect(getPreviewConversion(file)).toBe(first.value)
    }
  })

  it('возвращает сохранённый результат без чтения файла', async () => {
    const arrayBuffer = vi.fn(async () => {
      throw new Error('файл не должен читаться')
    })
    const file = { name: 'cached.geojson', arrayBuffer } as unknown as File
    const result = {
      paths: { object: [[37.6, 55.7]] },
      points: { object: { coords: [37.6, 55.7] as [number, number], desc: 'Из кэша' } },
      metadata: [],
    }
    setPreviewConversion(file, result)

    const loaded = await loadPreviewConversion(file)

    expect(arrayBuffer).not.toHaveBeenCalled()
    expect(loaded).toEqual({ ok: true, value: result })
  })
})
