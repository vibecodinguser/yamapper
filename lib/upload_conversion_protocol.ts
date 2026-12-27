import type { CrsSelection } from '@/lib/crs'
import type { GeoConvertResult } from '@/lib/geo_converters'

export type ConversionWorkerRequest = {
  id: string
  buffer: ArrayBuffer
  fileName: string
  crs?: CrsSelection
  /** `false` — не разбивать длинные объекты (временные слои). */
  prepareForUpload?: boolean
}

export type ConversionWorkerResponse = {
  id: string
  result: GeoConvertResult
}
