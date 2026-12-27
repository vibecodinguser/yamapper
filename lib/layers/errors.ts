import type { MessageKey } from '@/lib/i18n'
import type { ConvertLayerFileErrorCode } from './convert'
import type { TileUrlErrorCode } from './tile_url'

export const tileUrlErrorKey = (code: TileUrlErrorCode): MessageKey => {
  switch (code) {
    case 'EMPTY_URL':
      return 'layers.errorEmptyUrl'
    case 'INVALID_URL':
      return 'layers.errorInvalidUrl'
    case 'NOT_HTTPS':
      return 'layers.errorNotHttps'
    case 'CREDENTIALS':
      return 'layers.errorCredentials'
    case 'MISSING_XYZ':
      return 'layers.errorMissingXyz'
    case 'MISSING_LAYERS':
      return 'layers.errorMissingLayers'
    case 'EMPTY_FORMAT':
      return 'layers.errorEmptyFormat'
    case 'INVALID_VERSION':
      return 'layers.errorInvalidVersion'
    case 'UNSUPPORTED_CRS':
      return 'layers.errorUnsupportedCrs'
    case 'INVALID_ZOOM':
      return 'layers.errorInvalidZoom'
  }
}

export const convertErrorKey = (code: ConvertLayerFileErrorCode): MessageKey => {
  switch (code) {
    case 'TOO_LARGE':
      return 'layers.errorTooLarge'
    case 'EMPTY':
      return 'layers.errorEmptyFile'
    case 'CONVERT_ERROR':
      return 'layers.errorConvert'
  }
}
