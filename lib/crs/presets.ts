import proj4 from 'proj4'
import type { CrsPreset } from './types'

/**
 * Часто встречающиеся системы координат.
 *
 * WGS84, Web Mercator и зоны UTM уже встроены в proj4. СК-42 и СК-95 — основа
 * многих региональных МСК центральной России; регистрируем их зоны 4–12, чтобы
 * работал и ручной ввод EPSG, а в списке показываем самые частые.
 */
const SK42_TOWGS84 = '25,-141,-78.5,0,-0.35,-0.736,0'
const SK95_TOWGS84 = '24.47,-130.89,-81.56,0,0,-0.13,-0.22'

const registerGaussKrugerZones = (baseCode: number, towgs84: string): void => {
  for (let zone = 4; zone <= 12; zone += 1) {
    const lon0 = 6 * zone - 3
    const x0 = zone * 1_000_000 + 500_000
    const definition =
      `+proj=tmerc +lat_0=0 +lon_0=${lon0} +k=1 +x_0=${x0} +y_0=0 ` +
      `+ellps=krass +towgs84=${towgs84} +units=m +no_defs`
    proj4.defs(`EPSG:${baseCode + zone}`, definition)
  }
}

registerGaussKrugerZones(28400, SK42_TOWGS84)
registerGaussKrugerZones(20000, SK95_TOWGS84)

export const CRS_PRESETS: readonly CrsPreset[] = [
  { id: 'wgs84', definition: 'EPSG:4326', labelKey: 'upload.crsPresetWgs84' },
  { id: 'web-mercator', definition: 'EPSG:3857', labelKey: 'upload.crsPresetWebMercator' },
  { id: 'sk42-z7', definition: 'EPSG:28407', labelKey: 'upload.crsPresetSk42Z7' },
  { id: 'sk42-z8', definition: 'EPSG:28408', labelKey: 'upload.crsPresetSk42Z8' },
  { id: 'sk95-z7', definition: 'EPSG:20007', labelKey: 'upload.crsPresetSk95Z7' },
  { id: 'sk95-z8', definition: 'EPSG:20008', labelKey: 'upload.crsPresetSk95Z8' },
]

export const findCrsPreset = (definition: string): CrsPreset | undefined =>
  CRS_PRESETS.find((preset) => preset.definition.toUpperCase() === definition.trim().toUpperCase())
