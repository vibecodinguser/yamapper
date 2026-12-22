import { describe, expect, it } from 'vitest'
import { formatFileSize } from '@/lib/file_size'

describe('formatFileSize', () => {
  it('форматирует байты, килобайты и мегабайты', () => {
    expect(formatFileSize(0)).toBe('0 Б')
    expect(formatFileSize(1024)).toBe('1.0 КБ')
    expect(formatFileSize(1536)).toBe('1.5 КБ')
    expect(formatFileSize(10 * 1024 * 1024)).toBe('10 МБ')
    expect(formatFileSize(1536 * 1024)).toBe('1.5 МБ')
  })

  it('возвращает пустую строку для некорректного значения', () => {
    expect(formatFileSize(Number.NaN)).toBe('')
    expect(formatFileSize(-1)).toBe('')
  })
})
