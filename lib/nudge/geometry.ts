/**
 * Геометрия сдвига: экранные пиксели → градусы и перенос координат.
 *
 * Сдвиг считается в экранных пикселях: пользователь смотрит на карту, и
 * «стрелка вправо» должна двигать объект вправо по экрану на любом зуме.
 * Перевод в координаты идёт через проекцию карты, поэтому инструмент не
 * зависит от конкретной системы координат НЯК.
 */

export type Point2 = [number, number]

type ProjectionLike = {
  toGlobalPixels?: (coords: number[], zoom: number) => number[]
  fromGlobalPixels?: (point: number[], zoom: number) => number[]
}

export type NudgeMapLike = {
  getZoom?: () => number
  options?: { get?: (name: string) => unknown }
}

/**
 * Достаёт настоящую карту из того, что отдаёт редактор.
 *
 * `attrs.map` — обёртка `map-service`: проекции у неё нет, настоящий
 * `ymaps.Map` лежит внутри и доступен через `getYMap()`. Если обёртки нет или
 * она не отдала карту, возвращаем то, что пришло: вызывающий код проверит
 * нужные ему поля.
 */
export const unwrapNudgeMap = (map: NudgeMapLike | null | undefined): NudgeMapLike | null => {
  if (!map || typeof map !== 'object') return null

  const wrapper = map as NudgeMapLike & { getYMap?: () => NudgeMapLike | null }
  if (typeof wrapper.getYMap === 'function') {
    try {
      const inner = wrapper.getYMap()
      if (inner && typeof inner === 'object') return inner
    } catch {
      // Обёртка могла быть уничтожена
    }
  }

  return map
}

const isFinitePoint = (value: unknown): value is Point2 =>
  Array.isArray(value) &&
  value.length >= 2 &&
  typeof value[0] === 'number' &&
  typeof value[1] === 'number' &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1])

const readProjection = (map: NudgeMapLike): ProjectionLike | null => {
  try {
    const projection = map.options?.get?.('projection')
    if (projection && typeof projection === 'object') {
      const candidate = projection as ProjectionLike
      if (typeof candidate.toGlobalPixels === 'function') return candidate
    }
  } catch {
    // Карта могла быть уничтожена
  }
  return null
}

const readZoom = (map: NudgeMapLike): number => {
  try {
    const zoom = map.getZoom?.()
    return typeof zoom === 'number' && Number.isFinite(zoom) ? zoom : 0
  } catch {
    return 0
  }
}

/** Точка геометрии: пара конечных чисел. */
export const isPoint = (value: unknown): value is Point2 => isFinitePoint(value)

/**
 * Первая точка координат любой вложенности.
 *
 * Нужна как якорь для перевода пикселей в градусы: для контура из нескольких
 * частей берётся точка первой части, и все части сдвигаются одним вектором.
 */
export const firstCoordinate = (coordinates: unknown): Point2 | null => {
  if (!Array.isArray(coordinates)) return null
  if (isPoint(coordinates)) return [coordinates[0], coordinates[1]]
  for (const child of coordinates) {
    const found = firstCoordinate(child)
    if (found) return found
  }
  return null
}

/**
 * Переносит координаты на вектор в градусах.
 *
 * Форма геометрии определяется по вложенности: точка — пара чисел, линия —
 * массив точек, полигон — массив линий, мультиполигон — массив полигонов.
 * Круг (`[центр, радиус]`) переносится особо: радиус — не координата.
 */
export const translateCoordinates = (
  coordinates: unknown,
  delta: Point2,
  geometryType?: string | null,
): unknown => {
  if (geometryType === 'Circle' && Array.isArray(coordinates)) {
    const [center, radius] = coordinates
    if (!isPoint(center)) return coordinates
    return [[center[0] + delta[0], center[1] + delta[1]], radius]
  }
  if (!Array.isArray(coordinates)) return coordinates
  if (isPoint(coordinates)) {
    return [coordinates[0] + delta[0], coordinates[1] + delta[1]]
  }
  return coordinates.map((child) => translateCoordinates(child, delta, null))
}

/**
 * Вектор в градусах, который на экране даёт сдвиг `delta` пикселей.
 *
 * Сначала пробуем точную обратную проекцию (`fromGlobalPixels`). Если её нет,
 * считаем локальный якобиан по `toGlobalPixels` рядом с якорем: для шага в
 * единицы пикселей линейного приближения достаточно, а зависимость от
 * конкретной проекции исчезает.
 */
export const pixelDeltaToGeoDelta = (
  map: NudgeMapLike,
  anchor: Point2,
  delta: Point2,
): Point2 | null => {
  const projection = readProjection(map)
  if (!projection?.toGlobalPixels) return null
  const zoom = readZoom(map)

  try {
    const base = projection.toGlobalPixels(anchor, zoom)
    if (!isFinitePoint(base)) return null
    const target: Point2 = [base[0] + delta[0], base[1] + delta[1]]

    if (typeof projection.fromGlobalPixels === 'function') {
      const geo = projection.fromGlobalPixels(target, zoom)
      if (isFinitePoint(geo)) {
        return [geo[0] - anchor[0], geo[1] - anchor[1]]
      }
    }

    return solveByLocalJacobian(projection, anchor, base, delta, zoom)
  } catch {
    // Карта могла быть уничтожена
    return null
  }
}

/** Шаг для численной производной проекции, градусы (доли метра). */
const JACOBIAN_STEP = 1e-5

const solveByLocalJacobian = (
  projection: ProjectionLike,
  anchor: Point2,
  base: Point2,
  delta: Point2,
  zoom: number,
): Point2 | null => {
  const toPixels = projection.toGlobalPixels
  if (!toPixels) return null

  const byLat = toPixels([anchor[0] + JACOBIAN_STEP, anchor[1]], zoom)
  const byLng = toPixels([anchor[0], anchor[1] + JACOBIAN_STEP], zoom)
  if (!isFinitePoint(byLat) || !isFinitePoint(byLng)) return null

  // Столбцы якобиана: производные пикселей по широте и долготе.
  const a = (byLat[0] - base[0]) / JACOBIAN_STEP
  const b = (byLng[0] - base[0]) / JACOBIAN_STEP
  const c = (byLat[1] - base[1]) / JACOBIAN_STEP
  const d = (byLng[1] - base[1]) / JACOBIAN_STEP

  const det = a * d - b * c
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null

  return [(d * delta[0] - b * delta[1]) / det, (-c * delta[0] + a * delta[1]) / det]
}
