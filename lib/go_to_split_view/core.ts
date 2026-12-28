/**
 * Чистая логика разметки и гео-маркеров разделенного экрана Go To (Hexagonal Architecture Core).
 */
import type { MapLocation } from '@/lib/go_to_link'

export const SPLIT_ROOT_ID = 'nmapUploaderSplit'
export const SPLIT_BANNER_ID = 'nmapUploaderSplitBanner'
export const SPLIT_BANNER_WARNING_CLASS = 'yamapper-split-banner--warning'

/**
 * Класс плавающего баннера — только для случая, когда шапки и поиска нет.
 *
 * Обычно баннер стоит сразу после поля поиска в шапке. Если ни поиска, ни
 * шапки на странице нет (чужая раскладка, нет прав записи), баннер
 * фиксируется поверх карты.
 */
export const SPLIT_BANNER_FLOATING_CLASS = 'yamapper-split-banner--floating'

export const SPLIT_MAX_RECOMMENDED_ZOOM = 18
export const LEFT_CURSOR_OVERLAY_CLASS = 'yamapper-split__left-cursor-overlay'
export const RIGHT_CURSOR_OVERLAY_CLASS = 'yamapper-split__cursor-overlay'
export const CURSOR_MARKER_CLASS = 'yamapper-split__cursor-marker'
export const CURSOR_MARKER_VISIBLE_CLASS = 'yamapper-split__cursor-marker--visible'
export const CURSOR_MARKER_REMOTE_CLASS = 'yamapper-split__cursor-marker--remote'

export const SPLIT_OVERLAY_CLASS = 'yamapper-split--overlay'
export const SPLIT_OVERLAY_ACTIVE_CLASS = 'yamapper-split-overlay-active'
export const SPLIT_HANDLE_ID = 'nmapUploaderSplitHandle'
export const SPLIT_HANDLE_CLASS = 'yamapper-split__handle'
export const SPLIT_CONTROLS_ID = 'nmapUploaderSplitControls'
export const SPLIT_CONTROLS_CLASS = 'yamapper-split__controls'
export const SPLIT_POSITION_CSS_VAR = '--yamapper-split-position'
export const SPLIT_DEFAULT_POSITION = 50
export const SPLIT_KEYBOARD_STEP = 5

export type SplitSyncMode = 'full' | 'center' | 'independent'
export type SplitLayoutMode = 'split' | 'overlay'

export const SPLIT_SYNC_MODES: readonly SplitSyncMode[] = ['full', 'center', 'independent']
export const SPLIT_LAYOUT_MODES: readonly SplitLayoutMode[] = ['split', 'overlay']

export const normalizeSplitSyncMode = (value: unknown): SplitSyncMode =>
  value === 'center' || value === 'independent' ? value : 'full'

export const normalizeSplitLayoutMode = (value: unknown): SplitLayoutMode =>
  value === 'overlay' ? 'overlay' : 'split'

/** Ограничивает позицию шторки диапазоном 0–100%. */
export const clampSplitPosition = (value: unknown): number => {
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(numeric)) return SPLIT_DEFAULT_POSITION
  return Math.min(100, Math.max(0, numeric))
}

/** Позиция шторки в процентах по координате указателя. */
export const splitPositionFromClientX = (clientX: number, viewportWidth: number): number => {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return SPLIT_DEFAULT_POSITION
  return clampSplitPosition((clientX / viewportWidth) * 100)
}

/** Новая позиция шторки по клавише слайдера. */
export const stepSplitPosition = (current: number, key: string): number => {
  const base = clampSplitPosition(current)
  if (key === 'Home') return 0
  if (key === 'End') return 100
  if (key === 'ArrowLeft') return clampSplitPosition(base - SPLIT_KEYBOARD_STEP)
  if (key === 'ArrowRight') return clampSplitPosition(base + SPLIT_KEYBOARD_STEP)
  return base
}

const centersEqual = (a: MapLocation, b: MapLocation, epsilon = 1.1e-5): boolean =>
  Math.abs(a.latitude - b.latitude) < epsilon && Math.abs(a.longitude - b.longitude) < epsilon

/**
 * Вид, который нужно отправить второй карте при изменении исходной.
 *
 * - `full` — центр и зум как есть;
 * - `center` — только центр, зум получателя сохраняется;
 * - `independent` — ничего не отправляется.
 */
export const resolveOutgoingLocation = (
  source: MapLocation,
  target: MapLocation | null,
  mode: SplitSyncMode,
): MapLocation | null => {
  if (mode === 'independent') return null
  if (mode === 'center') {
    return { ...source, zoom: target?.zoom ?? source.zoom }
  }
  return source
}

/**
 * Вид, который нужно применить к первой карте по входящему виду второй.
 *
 * В `center` зум первой карты не меняется, даже если Nakarte его прислал.
 */
export const resolveIncomingLocation = (
  incoming: MapLocation,
  current: MapLocation | null,
  mode: SplitSyncMode,
): MapLocation | null => {
  if (mode === 'independent') return null
  if (mode === 'center') {
    return { ...incoming, zoom: current?.zoom ?? incoming.zoom }
  }
  return incoming
}

export const splitCentersEqual = centersEqual

/**
 * Куда встаёт баннер: сразу после поля поиска в шапке.
 *
 * Разметка шапки (из бандла редактора): `div.nk-search-view` → поле
 * `div.nk-suggest.nk-search-view__suggest`. Баннер — следующий элемент после
 * поля, поэтому он читается как продолжение поиска и не попадает в конец
 * flex-строки шапки, где места уже нет и плашка сжимается в ноль.
 */
export const SPLIT_BANNER_ANCHOR_SELECTORS = [
  '.nk-search-view__suggest',
  '.nk-search-view',
] as const

export const SYNC_DEBOUNCE_MS = 40
export const URL_POLL_INTERVAL_MS = 120
export const WHEEL_ZOOM_STEP_THRESHOLD = 50
export const NAKARTE_ZOOM_PUSH_GRACE_MS = 450
export const SPLIT_OPENING_GRACE_MS = 800
const STALE_ZOOM_CENTER_EPSILON = 1e-4
export const SPLIT_RESIZED_ATTR = 'data-yamapper-split-resized'
export const CURSOR_MARKER_RADIUS = 8

export const NAK_ROOT_SELECTORS = [
  '.nk-app-view',
  '.nk-layout-view',
  '.nk-map-editor-view',
  '.nk-map-view',
  '.nk-map',
  "[class*='ymaps-2'][class*='-map']",
  '.ymaps-2-1-map',
] as const

export type SplitViewStatus = 'closed' | 'opening' | 'open' | 'closing'

export type PanelDimensions = {
  width: number
  height: number
}

export type PixelPosition = {
  x: number
  y: number
}

export type ResizedElementStyle = {
  element: HTMLElement
  width: string
  maxWidth: string
}

/**
 * Ограничивает координаты маркера курсора в пределах панели с учетом его радиуса.
 * Возвращает null, если курсор выходит за границы панели.
 */
export const clampMarkerPosition = (
  position: PixelPosition,
  panel: PanelDimensions,
  radius: number = CURSOR_MARKER_RADIUS,
): PixelPosition | null => {
  const { x, y } = position
  const { width, height } = panel

  if (x < 0 || x > width || y < 0 || y > height) return null

  return {
    x: Math.min(Math.max(x, radius), width - radius),
    y: Math.min(Math.max(y, radius), height - radius),
  }
}

/**
 * Проверяет, является ли полученный от Nakarte zoom эхом недавно отправленного зума (с задержкой).
 */
export const isStaleNakarteZoomEcho = (
  incoming: MapLocation,
  pending: MapLocation,
  epsilon: number = STALE_ZOOM_CENTER_EPSILON,
): boolean => {
  if (incoming.zoom === pending.zoom) return false

  return (
    Math.abs(incoming.latitude - pending.latitude) < epsilon &&
    Math.abs(incoming.longitude - pending.longitude) < epsilon
  )
}

/**
 * Рассчитывает количество шагов зума по дельте колеса мыши.
 */
export const calculateWheelZoomSteps = (
  deltaY: number,
  accumulator: number,
  threshold: number = WHEEL_ZOOM_STEP_THRESHOLD,
): { steps: number; newAccumulator: number } => {
  const updatedAccumulator = accumulator + deltaY
  if (Math.abs(updatedAccumulator) < threshold) {
    return { steps: 0, newAccumulator: updatedAccumulator }
  }

  const steps = Math.trunc(updatedAccumulator / threshold)
  const newAccumulator = updatedAccumulator - steps * threshold
  return { steps, newAccumulator }
}
