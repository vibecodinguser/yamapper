/**
 * Мост MAIN ↔ isolated для буфера геометрии.
 *
 * MAIN-мир не видит `browser.storage`, поэтому буфер хранит изолированный
 * скрипт, а редактор запрашивает и записывает его через `window.postMessage`.
 * Формат сообщений проверяется здесь же, чтобы обе стороны понимали друг
 * друга одинаково.
 */

import { NMAPS_ORIGIN } from '@/lib/extension_origins'
import { type GeometryClipboard, normalizeGeometryClipboard } from './types'

export const GEOMETRY_CLIPBOARD_STATE_MESSAGE_TYPE = 'nmap:geometry-clipboard-state'
export const GEOMETRY_CLIPBOARD_REQUEST_MESSAGE_TYPE = 'nmap:geometry-clipboard-request'
export const GEOMETRY_CLIPBOARD_WRITE_MESSAGE_TYPE = 'nmap:geometry-clipboard-write'
export const GEOMETRY_CLIPBOARD_DISPOSE_MESSAGE_TYPE = 'nmap:geometry-clipboard-dispose'

type ClipboardStateMessage = {
  type: typeof GEOMETRY_CLIPBOARD_STATE_MESSAGE_TYPE
  clipboard: GeometryClipboard | null
}

type ClipboardWriteMessage = {
  type: typeof GEOMETRY_CLIPBOARD_WRITE_MESSAGE_TYPE
  clipboard: GeometryClipboard
}

export const postGeometryClipboardState = (clipboard: GeometryClipboard | null): void => {
  if (typeof window === 'undefined') return
  window.postMessage(
    {
      type: GEOMETRY_CLIPBOARD_STATE_MESSAGE_TYPE,
      clipboard: clipboard ? normalizeGeometryClipboard(clipboard) : null,
    } satisfies ClipboardStateMessage,
    NMAPS_ORIGIN,
  )
}

export const requestGeometryClipboardState = (): void => {
  if (typeof window === 'undefined') return
  window.postMessage({ type: GEOMETRY_CLIPBOARD_REQUEST_MESSAGE_TYPE }, NMAPS_ORIGIN)
}

export const postGeometryClipboardWrite = (clipboard: GeometryClipboard): void => {
  if (typeof window === 'undefined') return
  const normalized = normalizeGeometryClipboard(clipboard)
  if (!normalized) return
  window.postMessage(
    {
      type: GEOMETRY_CLIPBOARD_WRITE_MESSAGE_TYPE,
      clipboard: normalized,
    } satisfies ClipboardWriteMessage,
    NMAPS_ORIGIN,
  )
}

export const postGeometryClipboardDispose = (): void => {
  if (typeof window === 'undefined') return
  window.postMessage({ type: GEOMETRY_CLIPBOARD_DISPOSE_MESSAGE_TYPE }, NMAPS_ORIGIN)
}

export const parseGeometryClipboardStateMessage = (
  data: unknown,
): { clipboard: GeometryClipboard | null } | null => {
  if (!data || typeof data !== 'object') return null
  const message = data as { type?: string; clipboard?: unknown }
  if (message.type !== GEOMETRY_CLIPBOARD_STATE_MESSAGE_TYPE) return null
  return { clipboard: normalizeGeometryClipboard(message.clipboard) }
}

export const parseGeometryClipboardWriteMessage = (data: unknown): GeometryClipboard | null => {
  if (!data || typeof data !== 'object') return null
  const message = data as { type?: string; clipboard?: unknown }
  if (message.type !== GEOMETRY_CLIPBOARD_WRITE_MESSAGE_TYPE) return null
  return normalizeGeometryClipboard(message.clipboard)
}

export const isGeometryClipboardRequestMessage = (data: unknown): boolean =>
  Boolean(data) &&
  typeof data === 'object' &&
  (data as { type?: string }).type === GEOMETRY_CLIPBOARD_REQUEST_MESSAGE_TYPE

export const isGeometryClipboardDisposeMessage = (data: unknown): boolean =>
  Boolean(data) &&
  typeof data === 'object' &&
  (data as { type?: string }).type === GEOMETRY_CLIPBOARD_DISPOSE_MESSAGE_TYPE
