import { type BinaryPayload, normalizeBinaryBuffer } from '@/lib/binary_buffer'
import type { CrsSelection } from '@/lib/crs'
import { ERR_SHAPEFILE, ProcessingError } from '@/lib/errors'
import { getFileExtension } from '@/lib/formats'
import type { ProcessResult } from '@/lib/nmap_index'
import { prepareUploadResult } from '@/lib/upload_geometry'
import {
  type ConverterInput,
  processGeoJsonFile,
  processGpx,
  processKml,
  processTopoJson,
  processWkt,
  processZip,
} from './format_processors'

export * from './format_processors'

export * from './zip_handler'

type FileProcessor = (input: ConverterInput) => Promise<ProcessResult>

const extensionProcessors: Record<string, FileProcessor> = {
  zip: processZip,
  gpx: processGpx,
  kml: processKml,
  kmz: processKml,
  geojson: processGeoJsonFile,
  topojson: processTopoJson,
  wkt: processWkt,
}

type UploadFileInput = {
  name: string
  buffer: ArrayBuffer | BinaryPayload
  crs?: CrsSelection
  /**
   * Разбивать длинные объекты и считать отчёт проверки геометрии.
   * Для временных референсных слоёв разбиение не нужно: геометрия
   * показывается как есть.
   */
  prepareForUpload?: boolean
}

/** Универсальная точка входа: выбор обработчика по расширению. */
export const processFile = async ({
  name,
  buffer,
  crs,
  prepareForUpload = true,
}: UploadFileInput): Promise<ProcessResult> => {
  const normalizedBuffer = normalizeBinaryBuffer(buffer)
  const extension = getFileExtension(name)
  const nameParts = name.split('/')
  const fileDesc = nameParts.pop() ?? name
  const processor = extensionProcessors[extension]
  if (processor === undefined) {
    throw new ProcessingError(ERR_SHAPEFILE, `Неподдерживаемый тип файла: .${extension}`)
  }

  const result = await processor({ buffer: normalizedBuffer, fileDesc, crs })
  return prepareForUpload ? prepareUploadResult(result) : result
}
