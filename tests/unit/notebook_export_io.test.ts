// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  copyTextToClipboard,
  downloadTextFile,
  NOTEBOOK_EXPORT_MIME_TYPES,
} from '@/lib/notebook_export'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('notebook_export: скачивание и буфер обмена', () => {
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
      expect(this.download).toBe('notebook-2026-12-26.geojson')
      expect(this.getAttribute('href')).toBe('blob:test')
    })

    downloadTextFile({
      fileName: 'notebook-2026-12-26.geojson',
      content: '{"type":"FeatureCollection"}',
      mimeType: NOTEBOOK_EXPORT_MIME_TYPES.geojson,
    })

    expect(createObjectURL).toHaveBeenCalledOnce()
    expect(click).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test')
  })

  it('копирует текст через Clipboard API', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    await expect(copyTextToClipboard('37, 55')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('37, 55')
  })

  it('возвращает false, если браузер не дал скопировать текст', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    })
    document.execCommand = vi.fn(() => false)

    await expect(copyTextToClipboard('37, 55')).resolves.toBe(false)
  })
})
