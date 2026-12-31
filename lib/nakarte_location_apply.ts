import type { MapLocation } from '@/lib/go_to/links'
import {
  buildNakarteHash,
  mapNmapsLayerToNakarte,
  normalizeMapLocation,
  replaceNakarteSettingsInHash,
  type SplitLocationMessage,
  sanitizeNakarteSettings,
  YAMAPPER_MSG_SOURCE,
} from '@/lib/go_to_map_sync'

const readLayersFromNakarteHash = (hash: string): string => {
  const layersMatch = hash.match(/(?:^|&)l=([^&]+)/u)
  return layersMatch?.[1] ?? 'S/K'
}

const replaceHashAndNotify = (nextHash: string): void => {
  const nextHref = `${window.location.origin}${window.location.pathname}${window.location.search}#${nextHash}`
  if (window.location.href === nextHref) return

  history.replaceState(history.state, '', `#${nextHash}`)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}

/** Применяет вид карты через replaceState без перезагрузки iframe (MAIN world nakarte). */
export const applyNakarteLocationToPage = (location: MapLocation): void => {
  const normalized = normalizeMapLocation(location)
  const currentHash = window.location.hash
  const defaultLayers = normalized.layer
    ? mapNmapsLayerToNakarte(normalized.layer)
    : readLayersFromNakarteHash(currentHash)
  const nextHash = buildNakarteHash(normalized, defaultLayers, currentHash)
  replaceHashAndNotify(nextHash)
}

/** Меняет набор слоёв Nakarte, не трогая положение карты (`m=`). */
export const applyNakarteSettingsToPage = (settings: string): void => {
  const sanitized = sanitizeNakarteSettings(settings)
  if (!sanitized) return
  const nextHash = replaceNakarteSettingsInHash(window.location.hash, sanitized)
  replaceHashAndNotify(nextHash)
}

export const parseSetLocationMessage = (data: unknown): MapLocation | null => {
  if (!data || typeof data !== 'object') return null

  const message = data as SplitLocationMessage
  if (message.source !== YAMAPPER_MSG_SOURCE) return null
  if (message.type !== 'set_location' || !message.location) return null

  return normalizeMapLocation(message.location)
}

export const parseApplySettingsMessage = (data: unknown): string | null => {
  if (!data || typeof data !== 'object') return null

  const message = data as SplitLocationMessage
  if (message.source !== YAMAPPER_MSG_SOURCE) return null
  if (message.type !== 'apply_settings' || typeof message.settings !== 'string') return null

  const sanitized = sanitizeNakarteSettings(message.settings)
  return sanitized || null
}
