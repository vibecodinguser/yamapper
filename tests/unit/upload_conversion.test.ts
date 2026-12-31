import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CONVERSION_WORKER_THRESHOLD_BYTES,
  convertGeoFile,
  shouldUseConversionWorker,
} from '@/lib/upload_conversion'
import { parseXmlDocument } from '@/lib/xml/parse_xml'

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

const makeFile = (name: string, buffer: ArrayBuffer, size?: number): File =>
  ({
    name,
    size: size ?? buffer.byteLength,
    arrayBuffer: async () => buffer,
  }) as unknown as File

class FakeWorker {
  static instances: FakeWorker[] = []
  static onPostMessage: ((worker: FakeWorker, request: unknown) => void) | null = null

  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: (() => void) | null = null
  postMessage = vi.fn((request: unknown, _transfer?: Transferable[]) => {
    FakeWorker.onPostMessage?.(this, request)
  })
  terminate = vi.fn()

  constructor(
    public url: URL,
    public options?: WorkerOptions,
  ) {
    FakeWorker.instances.push(this)
  }
}

const installFakeWorker = (
  onPostMessage?: (worker: FakeWorker, request: { id: string }) => void,
): void => {
  FakeWorker.instances = []
  FakeWorker.onPostMessage =
    (onPostMessage as ((worker: FakeWorker, request: unknown) => void) | undefined) ??
    ((worker, request) => {
      worker.onmessage?.({
        data: {
          id: (request as { id: string }).id,
          result: {
            ok: true,
            value: { paths: {}, points: {}, metadata: [] },
          },
        },
      } as MessageEvent)
    })
  vi.stubGlobal('Worker', FakeWorker)
}

afterEach(() => {
  vi.unstubAllGlobals()
  FakeWorker.onPostMessage = null
})

describe('upload_conversion: Web Worker для тяжёлых файлов', () => {
  it('конвертирует файл больше порога в Worker и завершает воркер', async () => {
    installFakeWorker()
    const buffer = geojsonBuffer()
    const file = makeFile('heavy.geojson', buffer, CONVERSION_WORKER_THRESHOLD_BYTES)

    expect(shouldUseConversionWorker(file)).toBe(true)
    const result = await convertGeoFile({ file })

    expect(result.ok).toBe(true)
    expect(FakeWorker.instances).toHaveLength(1)
    const worker = FakeWorker.instances[0]
    expect(worker.postMessage).toHaveBeenCalledTimes(1)
    const request = worker.postMessage.mock.calls[0]?.[0] as {
      fileName: string
      buffer: ArrayBuffer
    }
    expect(request.fileName).toBe('heavy.geojson')
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('не запускает Worker для лёгкого файла', async () => {
    installFakeWorker()
    const file = makeFile('small.geojson', geojsonBuffer())

    expect(shouldUseConversionWorker(file)).toBe(false)
    const result = await convertGeoFile({ file })

    expect(result.ok).toBe(true)
    expect(FakeWorker.instances).toHaveLength(0)
  })

  it('прерывает конвертацию и останавливает Worker по AbortSignal', async () => {
    installFakeWorker(() => {
      // Воркер не отвечает: проверяем именно отмену.
    })
    const controller = new AbortController()
    const file = makeFile('heavy.geojson', geojsonBuffer(), CONVERSION_WORKER_THRESHOLD_BYTES)
    const promise = convertGeoFile({ file, signal: controller.signal })

    await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(1))
    controller.abort()

    await expect(promise).rejects.toMatchObject({ name: 'AbortError' })
    expect(FakeWorker.instances[0].terminate).toHaveBeenCalled()
  })

  it('падает обратно на главный поток при ошибке Worker', async () => {
    installFakeWorker((worker) => {
      worker.onerror?.({ message: 'worker failed' } as ErrorEvent)
    })
    const file = makeFile('heavy.geojson', geojsonBuffer(), CONVERSION_WORKER_THRESHOLD_BYTES)

    const result = await convertGeoFile({ file })

    expect(result.ok).toBe(true)
    expect(FakeWorker.instances[0].terminate).toHaveBeenCalled()
  })
})

describe('parseXmlDocument без DOMParser', () => {
  it('разбирает XML через @xmldom/xmldom, когда DOMParser недоступен', () => {
    vi.stubGlobal('DOMParser', undefined)
    const doc = parseXmlDocument('<kml><Document><name>Тест</name></Document></kml>')

    expect(doc.documentElement?.nodeName).toBe('kml')
  })

  it('конвертирует KML и GPX в окружении без DOMParser (путь Web Worker)', async () => {
    vi.stubGlobal('DOMParser', undefined)
    const { readKmlFixtureBuffer } = await import('../fixtures/kml_fixtures')
    const { readGpxFixtureBuffer } = await import('../fixtures/gpx_fixtures')

    const kmlResult = await convertGeoFile({
      file: makeFile('point.kml', readKmlFixtureBuffer('point.kml')),
    })
    expect(kmlResult.ok).toBe(true)
    if (kmlResult.ok) expect(Object.keys(kmlResult.value.points)).toHaveLength(1)

    const gpxResult = await convertGeoFile({
      file: makeFile('track.gpx', readGpxFixtureBuffer('track.gpx')),
    })
    expect(gpxResult.ok).toBe(true)
    if (gpxResult.ok) expect(Object.keys(gpxResult.value.paths).length).toBeGreaterThan(0)
  })
})
