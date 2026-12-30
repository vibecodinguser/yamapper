// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadTextFile } from '@/lib/download'
import { OBJECT_EXPORT_MIME_TYPES } from '@/lib/object_export'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('download: скачивание файла', () => {
  it('скачивает текст с нужным MIME-типом и именем', () => {
    const createObjectURL = vi.fn(() => 'blob:test')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.download).toBe('object-120112715.geojson')
      expect(this.getAttribute('href')).toBe('blob:test')
    })

    downloadTextFile({
      fileName: 'object-120112715.geojson',
      content: '{"type":"FeatureCollection"}',
      mimeType: OBJECT_EXPORT_MIME_TYPES.geojson,
    })

    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(click).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test')
  })
})
