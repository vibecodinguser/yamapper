import { DOMParser as XmlDomParser } from '@xmldom/xmldom'
import { processGeoFile } from '@/lib/geo_converters'
import type {
  ConversionWorkerRequest,
  ConversionWorkerResponse,
} from './upload_conversion_protocol'

// В Web Worker нет DOMParser: KML/GPX разбираются через @xmldom/xmldom.
if (typeof globalThis.DOMParser === 'undefined') {
  globalThis.DOMParser = XmlDomParser as unknown as typeof DOMParser
}

type ConversionWorkerScope = {
  onmessage: ((event: MessageEvent<ConversionWorkerRequest>) => void) | null
  postMessage: (message: ConversionWorkerResponse) => void
}

const workerScope = self as unknown as ConversionWorkerScope

workerScope.onmessage = (event) => {
  const { id, buffer, fileName, crs, prepareForUpload } = event.data
  void (async () => {
    try {
      const result = await processGeoFile({ buffer, fileName, crs, prepareForUpload })
      workerScope.postMessage({ id, result })
    } catch (error: unknown) {
      workerScope.postMessage({
        id,
        result: {
          ok: false,
          error: {
            code: 'ERR_UNKNOWN',
            message: error instanceof Error ? error.message : String(error),
          },
        },
      })
    }
  })()
}
