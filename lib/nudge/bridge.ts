/**
 * Мост между инструментом сдвига и активностью редактора НЯК.
 *
 * Всё нужное редактор отдаёт представлению через `onViewAttrsRequest()`:
 * карту, объект, части контура и обработчики правки. Сверх этого инструмент
 * берёт у активности только менеджер команд — по набору методов, а не по
 * минифицированному имени поля.
 *
 * Два способа правки:
 * - контур (`elements` + `onChangeElementCoords`) — двигаем все части контура;
 * - простая геометрия (`onChangeCoords`) — двигаем геометрию объекта целиком.
 *
 * Устройство редактора описано в `docs/editor/nmaps-editor-internals.md`.
 */

import { captureCommand, type EditorCommand, findCommandManager } from '@/lib/editor_commands'
import { type NudgeMapLike, unwrapNudgeMap } from './geometry'

type GeometryLike = {
  getType?: () => string
  getCoordinates?: () => unknown
  setCoordinates?: (coordinates: unknown) => unknown
}

type GeoObjectLike = {
  getId?: () => string
  getGeometry?: () => GeometryLike | null
}

/** Коллекция объектов: её рисует представление редактора. */
type CollectionLike = {
  get?: () => GeoObjectLike[]
  getGeoObjects?: () => CollectionLike
}

type ViewAttrsLike = {
  map?: NudgeMapLike | null
  geoObject?: GeoObjectLike | null
  elements?: CollectionLike | null
  editableElements?: CollectionLike | null
  onChangeElementCoords?: (element: unknown, coordinates: unknown) => unknown
  onChangeCoords?: (payload: { coords: unknown }) => unknown
}

type ActivityLike = {
  onViewAttrsRequest?: () => unknown
  params?: { geoObject?: GeoObjectLike | null; [key: string]: unknown }
}

/** Что двигаем: части контура или геометрию объекта. */
export type NudgeScope = 'elements' | 'geometry'

/** Почему двигать нельзя; `null` — можно. */
export type NudgeUnavailableReason = 'nothing' | 'commands' | 'no-handler' | 'no-map'

/** Часть, которую инструмент сдвигает. */
export type NudgePart = {
  /** id элемента контура; для простой геометрии — `geometry`. */
  id: string
  coordinates: unknown
  /** Тип геометрии (`LineString`, `Polygon`, `Circle`…), если редактор его отдал. */
  geometryType: string | null
  /** Куда пишется предпросмотр: та же геометрия, что рисует редактор. */
  geometry: GeometryLike
}

/** Итоговое положение части: одна правка на всю серию нажатий. */
export type NudgeMove = {
  id: string
  coordinates: unknown
}

/** Что инструменту нужно от открытого редактора. */
export type NudgeEditor = {
  getMap: () => NudgeMapLike | null
  getScope: () => NudgeScope | null
  getParts: () => NudgePart[]
  /** Мгновенный показ нового положения, мимо истории редактора. */
  preview: (part: NudgePart, coordinates: unknown) => boolean
  /** Записывает серию в историю одной командой; `false` — редактор отказал. */
  commit: (moves: NudgeMove[]) => boolean
  getUnavailableReason: () => NudgeUnavailableReason | null
}

const readAttrs = (activity: ActivityLike): ViewAttrsLike | null => {
  try {
    const attrs = activity.onViewAttrsRequest?.()
    return attrs && typeof attrs === 'object' ? (attrs as ViewAttrsLike) : null
  } catch {
    return null
  }
}

/**
 * Объект редактора: у контейнерных активностей `attrs` содержит только тулбар,
 * а объект лежит в `params`.
 */
const readGeoObject = (
  activity: ActivityLike,
  attrs: ViewAttrsLike | null,
): GeoObjectLike | null => {
  const fromAttrs = attrs?.geoObject
  if (fromAttrs) return fromAttrs
  const fromParams = activity.params?.geoObject
  return fromParams && typeof fromParams === 'object' ? fromParams : null
}

const readElementsCollection = (attrs: ViewAttrsLike | null): CollectionLike | null =>
  attrs?.elements ?? attrs?.editableElements ?? null

const readElements = (collection: CollectionLike | null): GeoObjectLike[] => {
  if (!collection) return []
  try {
    if (typeof collection.get === 'function') {
      const items = collection.get()
      return Array.isArray(items) ? items : []
    }
    const nested = collection.getGeoObjects?.()
    if (nested && typeof nested.get === 'function') {
      const items = nested.get()
      return Array.isArray(items) ? items : []
    }
  } catch {
    // Коллекция могла быть изменена во время обхода
  }
  return []
}

const readId = (element: GeoObjectLike): string => {
  try {
    return String(element.getId?.() ?? '')
  } catch {
    return ''
  }
}

const readPart = (element: GeoObjectLike, id: string): NudgePart | null => {
  try {
    const geometry = element.getGeometry?.()
    if (!geometry || typeof geometry.getCoordinates !== 'function') return null
    const coordinates = geometry.getCoordinates()
    if (coordinates === undefined || coordinates === null) return null
    return {
      id,
      coordinates,
      geometryType: typeof geometry.getType === 'function' ? geometry.getType() : null,
      geometry,
    }
  } catch {
    return null
  }
}

/**
 * Геометрия объекта активности.
 *
 * У контейнерных активностей (контур объекта) `getGeometry()` бросает: своей
 * геометрии у контура нет, части лежат в `elements`. Без `try` одна такая
 * активность роняла бы весь разбор и инструмент не включался бы никогда.
 */
const readObjectGeometry = (
  activity: ActivityLike,
  attrs: ViewAttrsLike | null,
): GeometryLike | null => {
  try {
    return readGeoObject(activity, attrs)?.getGeometry?.() ?? null
  } catch {
    return null
  }
}

const readScope = (activity: ActivityLike, attrs: ViewAttrsLike | null): NudgeScope | null => {
  if (!attrs) return null
  if (readElements(readElementsCollection(attrs)).length > 0) return 'elements'
  const geometry = readObjectGeometry(activity, attrs)
  if (geometry && typeof geometry.getCoordinates === 'function') return 'geometry'
  return null
}

const hasHandler = (attrs: ViewAttrsLike | null, scope: NudgeScope): boolean => {
  if (!attrs) return false
  return scope === 'elements'
    ? typeof attrs.onChangeElementCoords === 'function'
    : typeof attrs.onChangeCoords === 'function'
}

const readMap = (attrs: ViewAttrsLike | null): NudgeMapLike | null => unwrapNudgeMap(attrs?.map)

/** Собирает мост к активности редактора; `null`, если это не редактор. */
export const createNudgeBridge = (activity: unknown): NudgeEditor | null => {
  if (!activity || typeof activity !== 'object') return null
  const candidate = activity as ActivityLike
  if (typeof candidate.onViewAttrsRequest !== 'function') return null

  const getScope = (): NudgeScope | null => readScope(candidate, readAttrs(candidate))

  const getParts = (): NudgePart[] => {
    const attrs = readAttrs(candidate)
    const scope = readScope(candidate, attrs)
    if (!scope) return []

    if (scope === 'elements') {
      const parts: NudgePart[] = []
      for (const element of readElements(readElementsCollection(attrs))) {
        const id = readId(element)
        if (!id) continue
        const part = readPart(element, id)
        if (part) parts.push(part)
      }
      return parts
    }

    const geometry = readObjectGeometry(candidate, attrs)
    if (!geometry) return []
    const part = readPart({ getGeometry: () => geometry }, 'geometry')
    return part ? [part] : []
  }

  const commit = (moves: NudgeMove[]): boolean => {
    const attrs = readAttrs(candidate)
    const scope = readScope(candidate, attrs)
    if (!attrs || !scope || moves.length === 0) return false

    const commands = findCommandManager(candidate)
    if (!commands) return false

    const captured: EditorCommand[] = []

    if (scope === 'elements') {
      const onChange = attrs.onChangeElementCoords
      if (typeof onChange !== 'function') return false
      const elements = readElements(readElementsCollection(attrs))
      for (const move of moves) {
        const element = elements.find((item) => readId(item) === move.id)
        if (!element) return false
        const command = captureCommand(commands, () => onChange(element, move.coordinates))
        if (!command) return false
        captured.push(command)
      }
    } else {
      const onChange = attrs.onChangeCoords
      if (typeof onChange !== 'function') return false
      const [move] = moves
      if (!move) return false
      const command = captureCommand(commands, () => onChange({ coords: move.coordinates }))
      if (!command) return false
      captured.push(command)
    }

    try {
      commands.apply({
        apply: () => {
          for (const command of captured) command.apply()
        },
        // Обратный порядок: части контура пишутся в том же порядке, что и
        // правки редактора, поэтому снимаются с конца.
        undo: () => {
          for (const command of [...captured].reverse()) command.undo()
        },
        redo: () => {
          for (const command of captured) {
            if (typeof command.redo === 'function') command.redo()
            else command.apply()
          }
        },
      })
    } catch {
      return false
    }

    return true
  }

  return {
    getMap: () => readMap(readAttrs(candidate)),

    getScope,

    getParts,

    preview: (part, coordinates) => {
      try {
        if (typeof part.geometry.setCoordinates !== 'function') return false
        part.geometry.setCoordinates(coordinates)
        return true
      } catch {
        return false
      }
    },

    commit,

    getUnavailableReason: () => {
      const attrs = readAttrs(candidate)
      const scope = readScope(candidate, attrs)
      if (!scope) return 'nothing'
      if (!findCommandManager(candidate)) return 'commands'
      if (!hasHandler(attrs, scope)) return 'no-handler'
      if (!readMap(attrs)) return 'no-map'
      return null
    },
  }
}
