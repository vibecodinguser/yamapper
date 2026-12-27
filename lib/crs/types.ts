import type { MessageKey } from '@/lib/i18n'

/** Выбор системы координат исходного файла в интерфейсе загрузки. */
export type CrsSelection = { kind: 'auto' } | { kind: 'manual'; value: string }

export type CrsWarningCode = 'MISSING_PRJ' | 'UNRECOGNIZED_PRJ' | 'AMBIGUOUS_PRJ'

export type CrsReport = {
  /** Откуда взялась система координат. */
  status: 'wgs84' | 'detected' | 'manual' | 'assumed'
  /** Короткая подпись для интерфейса: EPSG:3857 или имя из WKT. */
  label: string
  /** Определение CRS, чтобы интерфейс мог подставить её в список выбора. */
  definition?: string
  warning?: CrsWarningCode
}

export type CrsPreset = {
  id: string
  definition: string
  labelKey: MessageKey
}

/** Функция перевода координаты из исходной CRS в WGS84. */
export type CrsTransform = (coordinate: [number, number]) => [number, number]
