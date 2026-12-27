import { beforeEach, describe, expect, it, vi } from 'vitest'
import { convertFileToLayerGeometry } from '@/lib/layers/convert'
import { convertGeoFile } from '@/lib/upload_conversion'

vi.mock('@/lib/upload_conversion', () => ({
  convertGeoFile: vi.fn(),
}))

const mockedConvert = vi.mocked(convertGeoFile)

const createFile = (name = 'roads.geojson', size = 10): File => {
  const file = new File(['x'.repeat(size)], name)
  return file
}

describe('convertFileToLayerGeometry', () => {
  beforeEach(() => {
    mockedConvert.mockReset()
  })

  it('переносит точки и пути, отмечая замкнутые контуры', async () => {
    mockedConvert.mockResolvedValue({
      ok: true,
      value: {
        metadata: [],
        points: {
          p1: { coords: [37.5, 55.7], desc: ' Точка ' },
          p2: { coords: [37.6, 55.8], desc: '' },
        },
        paths: {
          l1: [
            [37.5, 55.7],
            [37.6, 55.8],
          ],
          poly: [
            [37.5, 55.7],
            [37.6, 55.7],
            [37.6, 55.8],
            [37.5, 55.7],
          ],
          broken: [[37.5, 55.7]],
        },
      },
    })

    const result = await convertFileToLayerGeometry(createFile('roads.geojson'))

    expect(mockedConvert).toHaveBeenCalledWith(expect.objectContaining({ prepareForUpload: false }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.suggestedName).toBe('roads')
    expect(result.featureCount).toBe(4)
    expect(result.geometry.points).toEqual([
      { id: 'p1', coords: [37.5, 55.7], name: 'Точка' },
      { id: 'p2', coords: [37.6, 55.8], name: undefined },
    ])
    expect(result.geometry.paths.map((path) => [path.id, path.closed])).toEqual([
      ['l1', false],
      ['poly', true],
    ])
    expect(result.byteSize).toBeGreaterThan(0)
  })

  it('отказывает в файле больше лимита, не вызывая конвертацию', async () => {
    const result = await convertFileToLayerGeometry(createFile('big.geojson', 20), {
      maxBytes: 10,
    })
    expect(result).toEqual({
      ok: false,
      code: 'TOO_LARGE',
      message: expect.any(String),
    })
    expect(mockedConvert).not.toHaveBeenCalled()
  })

  it('возвращает EMPTY, если в файле нет геометрии', async () => {
    mockedConvert.mockResolvedValue({
      ok: true,
      value: { metadata: [], points: {}, paths: {} },
    })
    const result = await convertFileToLayerGeometry(createFile())
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe('EMPTY')
  })

  it('превращает ошибку конвертера в результат CONVERT_ERROR', async () => {
    mockedConvert.mockResolvedValue({
      ok: false,
      error: { code: 'ERR', message: 'Не удалось разобрать файл' },
    })
    const result = await convertFileToLayerGeometry(createFile())
    expect(result).toEqual({
      ok: false,
      code: 'CONVERT_ERROR',
      message: 'Не удалось разобрать файл',
    })
  })

  it('превращает исключение в CONVERT_ERROR', async () => {
    mockedConvert.mockRejectedValue(new Error('Сбой'))
    const result = await convertFileToLayerGeometry(createFile())
    expect(result).toEqual({ ok: false, code: 'CONVERT_ERROR', message: 'Сбой' })
  })

  it('пробрасывает отмену как AbortError', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      convertFileToLayerGeometry(createFile(), { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' })
  })
})
