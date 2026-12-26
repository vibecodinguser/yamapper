import { NMAPS_ORIGIN } from '@/lib/extension_origins'

export const AREA_MEASURE_ENABLED_MESSAGE_TYPE = 'nmap:area-measure-enabled'
export const AREA_MEASURE_REQUEST_MESSAGE_TYPE = 'nmap:area-measure-request'
export const AREA_MEASURE_DISPOSE_MESSAGE_TYPE = 'nmap:area-measure-dispose'

type AreaMeasureEnabledMessage = {
  type: typeof AREA_MEASURE_ENABLED_MESSAGE_TYPE
  enabled: boolean
}

export const postAreaMeasureEnabled = (enabled: boolean): void => {
  if (typeof window === 'undefined') return
  window.postMessage(
    { type: AREA_MEASURE_ENABLED_MESSAGE_TYPE, enabled } satisfies AreaMeasureEnabledMessage,
    NMAPS_ORIGIN,
  )
}

export const requestAreaMeasureState = (): void => {
  if (typeof window === 'undefined') return
  window.postMessage({ type: AREA_MEASURE_REQUEST_MESSAGE_TYPE }, NMAPS_ORIGIN)
}

export const postAreaMeasureDispose = (): void => {
  if (typeof window === 'undefined') return
  window.postMessage({ type: AREA_MEASURE_DISPOSE_MESSAGE_TYPE }, NMAPS_ORIGIN)
}

export const parseAreaMeasureEnabledMessage = (data: unknown): boolean | null => {
  if (!data || typeof data !== 'object') return null
  const message = data as Partial<AreaMeasureEnabledMessage>
  if (message.type !== AREA_MEASURE_ENABLED_MESSAGE_TYPE) return null
  return typeof message.enabled === 'boolean' ? message.enabled : null
}

export const isAreaMeasureRequestMessage = (data: unknown): boolean =>
  Boolean(data) &&
  typeof data === 'object' &&
  (data as { type?: string }).type === AREA_MEASURE_REQUEST_MESSAGE_TYPE

export const isAreaMeasureDisposeMessage = (data: unknown): boolean =>
  Boolean(data) &&
  typeof data === 'object' &&
  (data as { type?: string }).type === AREA_MEASURE_DISPOSE_MESSAGE_TYPE
