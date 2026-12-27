/**
 * Мост между буфером геометрии и активностью редактора НЯК.
 *
 * Редактор отдаёт представлению через `onViewAttrsRequest()` объект, части
 * контура, фабрики, обработчики правки и карту. Сверх этого мост берёт у
 * активности менеджер команд — по набору методов, а не по минифицированному
 * имени поля, — чтобы каждая операция ложилась в историю одной записью.
 *
 * Устройство редактора описано в `docs/editor/nmaps-editor-internals.md`.
 */

import { captureCommand, type EditorCommand, findCommandManager } from '@/lib/editor_commands'
import type { MetersShift } from './geometry'
import {
  firstCoordinate,
  geometryToParts,
  metersToGeoDelta,
  partsToGeometryCoordinates,
  translateByDelta,
} from './geometry'
import { type ClipboardPart, isFiniteCoordinate } from './types'

type GeometryLike = {
  getType?: () => string
  getCoordinates?: () => unknown
}

type GeoObjectLike = {
  getCategoryId?: () => string
  getGeometry?: () => GeometryLike | null
  getId?: () => string
  getSlavesByRole?: (role: string) => RelationLike | null
}

type CollectionLike = {
  get?: () => GeoObjectLike[]
  getGeoObjects?: () => CollectionLike
  add?: (geoObject: GeoObjectLike) => unknown
  remove?: (geoObject: GeoObjectLike) => unknown
}

type RelationLike = {
  addGeoObject?: (geoObject: GeoObjectLike) => unknown
  removeGeoObject?: (geoObject: GeoObjectLike) => unknown
}

type GeometryRestrictionsLike = {
  stopWatching?: (geometry: unknown) => unknown
}

type GeoObjectFactoryLike = {
  createGeoObject?: (params: Record<string, unknown>) => GeoObjectLike
}

type GeometryFactoryLike = {
  createPolyline?: (coordinates: number[][]) => unknown
}

type ViewAttrsLike = {
  geoObject?: GeoObjectLike | null
  elementRoleId?: string
  elementCategoryId?: string
  elements?: CollectionLike | null
  editableElements?: CollectionLike | null
  geoObjectFactory?: GeoObjectFactoryLike | null
  geometryFactory?: GeometryFactoryLike | null
  geometryRestrictionsManager?: GeometryRestrictionsLike | null
  onChangeElementCoords?: (element: unknown, coordinates: unknown) => unknown
  onChangeCoords?: (payload: { coords: unknown }) => unknown
}

type ActivityLike = {
  onViewAttrsRequest?: () => unknown
  params?: { geoObject?: GeoObjectLike | null; elementRoleId?: string; [key: string]: unknown }
}

/** Что редактирует активный объект: части контура или одну геометрию. */
export type ClipboardScope = 'elements' | 'geometry'

/** Итог операции: `unavailable` — хост не умеет, `failed` — ошибка с откатом. */
export type ClipboardActionResult = 'ok' | 'unavailable' | 'failed'

/** Что мосту нужно от открытого редактора. */
export type ClipboardEditor = {
  getScope: () => ClipboardScope | null
  getCategoryId: () => string | null
  /** Части геометрии активного объекта; id в буфер не попадают. */
  getParts: () => ClipboardPart[]
  canCopy: () => boolean
  canPaste: () => boolean
  canDuplicate: () => boolean
  canShift: () => boolean
  applyPaste: (
    parts: readonly ClipboardPart[],
    shift?: Partial<MetersShift>,
  ) => ClipboardActionResult
  applyDuplicate: (shift?: Partial<MetersShift>) => ClipboardActionResult
  applyShift: (shift: Partial<MetersShift>) => ClipboardActionResult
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

const readElementRoleId = (activity: ActivityLike, attrs: ViewAttrsLike | null): string | null => {
  const fromAttrs = attrs?.elementRoleId
  if (typeof fromAttrs === 'string' && fromAttrs) return fromAttrs
  const fromParams = activity.params?.elementRoleId
  return typeof fromParams === 'string' && fromParams ? fromParams : null
}

const readElementsCollection = (attrs: ViewAttrsLike | null): CollectionLike | null => {
  const candidate = attrs?.elements ?? attrs?.editableElements ?? null
  return candidate && typeof candidate === 'object' ? candidate : null
}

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

const readGeometry = (element: GeoObjectLike): GeometryLike | null => {
  try {
    const geometry = element.getGeometry?.()
    return geometry && typeof geometry === 'object' ? geometry : null
  } catch {
    return null
  }
}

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

const readCoordinates = (geometry: GeometryLike | null): unknown => {
  if (!geometry || typeof geometry.getCoordinates !== 'function') return null
  try {
    return geometry.getCoordinates()
  } catch {
    return null
  }
}

const readGeometryType = (geometry: GeometryLike | null): string | null => {
  if (!geometry || typeof geometry.getType !== 'function') return null
  try {
    const type = geometry.getType()
    return typeof type === 'string' && type ? type : null
  } catch {
    return null
  }
}

const readScope = (activity: ActivityLike, attrs: ViewAttrsLike | null): ClipboardScope | null => {
  if (!attrs) return null
  if (readElements(readElementsCollection(attrs)).length > 0) return 'elements'
  const geometry = readObjectGeometry(activity, attrs)
  if (readCoordinates(geometry) !== null) return 'geometry'
  return null
}

const canAddElements = (activity: ActivityLike, attrs: ViewAttrsLike | null): boolean => {
  if (!attrs) return false
  if (!readElementRoleId(activity, attrs)) return false
  if (!attrs.elementCategoryId) return false
  if (typeof attrs.geoObjectFactory?.createGeoObject !== 'function') return false
  if (typeof attrs.geometryFactory?.createPolyline !== 'function') return false
  const drawn = readElementsCollection(attrs)
  if (typeof drawn?.add !== 'function' || typeof drawn.remove !== 'function') return false
  const relation = readGeoObject(activity, attrs)?.getSlavesByRole?.(
    readElementRoleId(activity, attrs) ?? '',
  )
  return (
    typeof relation?.addGeoObject === 'function' && typeof relation.removeGeoObject === 'function'
  )
}

const readElementParts = (attrs: ViewAttrsLike): ClipboardPart[] => {
  const parts: ClipboardPart[] = []
  for (const element of readElements(readElementsCollection(attrs))) {
    const geometry = readGeometry(element)
    const converted = geometryToParts(readGeometryType(geometry), readCoordinates(geometry))
    if (converted) parts.push(...converted)
  }
  return parts
}

const cloneParts = (parts: readonly ClipboardPart[]): ClipboardPart[] =>
  parts.map((part) => ({
    coordinates: part.coordinates.map((point) => [point[0], point[1]]),
    name: part.name ?? null,
  }))

const shiftPartCoordinates = (
  coordinates: readonly number[][],
  delta: [number, number],
): number[][] => coordinates.map((point) => [point[0] + delta[0], point[1] + delta[1]])

const readDelta = (
  anchor: [number, number] | null,
  shift?: Partial<MetersShift>,
): [number, number] => {
  if (!anchor || !shift) return [0, 0]
  const dx = Number.isFinite(shift.dx) ? Number(shift.dx) : 0
  const dy = Number.isFinite(shift.dy) ? Number(shift.dy) : 0
  if (dx === 0 && dy === 0) return [0, 0]
  return metersToGeoDelta(anchor[1], { dx, dy })
}

const shiftGeometryCoordinates = (
  coordinates: unknown,
  geometryType: string | null,
  shift?: Partial<MetersShift>,
): unknown => {
  const anchor = firstCoordinate(coordinates)
  const delta = readDelta(anchor, shift)
  if (delta[0] === 0 && delta[1] === 0) return coordinates
  return translateByDelta(coordinates, delta, geometryType)
}

const runSingleCommand = (
  commands: NonNullable<ReturnType<typeof findCommandManager>>,
  command: EditorCommand,
): ClipboardActionResult => {
  try {
    commands.apply(command)
    return 'ok'
  } catch {
    try {
      command.undo()
    } catch {
      // Откат — последняя попытка; исход операции всё равно ошибка
    }
    return 'failed'
  }
}

const runCapturedCommands = (
  commands: NonNullable<ReturnType<typeof findCommandManager>>,
  captured: EditorCommand[],
): ClipboardActionResult => {
  let applied = false
  const command: EditorCommand = {
    apply: () => {
      const done: EditorCommand[] = []
      try {
        for (const item of captured) {
          item.apply()
          done.push(item)
        }
        applied = true
      } catch (error: unknown) {
        for (const item of [...done].reverse()) {
          try {
            item.undo()
          } catch {
            // Откат остальных частей продолжаем
          }
        }
        applied = false
        throw error
      }
    },
    undo: () => {
      for (const item of [...captured].reverse()) {
        try {
          item.undo()
        } catch {
          // Одна сломанная часть не должна оставлять остальные отменёнными
        }
      }
      applied = false
    },
    redo: () => {
      for (const item of captured) {
        if (typeof item.redo === 'function') item.redo()
        else item.apply()
      }
      applied = true
    },
  }

  try {
    commands.apply(command)
    return 'ok'
  } catch {
    if (applied) {
      try {
        command.undo()
      } catch {
        // Откат — последняя попытка
      }
    }
    return 'failed'
  }
}

const applyElementAdditions = (
  commands: NonNullable<ReturnType<typeof findCommandManager>>,
  attrs: ViewAttrsLike,
  relation: RelationLike,
  drawn: CollectionLike,
  elements: GeoObjectLike[],
): ClipboardActionResult => {
  const addElement = (element: GeoObjectLike): void => {
    relation.addGeoObject?.(element)
    try {
      drawn.add?.(element)
    } catch (error: unknown) {
      try {
        relation.removeGeoObject?.(element)
      } catch {
        // Связь могла не добавиться — всё равно пробрасываем исходную ошибку
      }
      throw error
    }
  }
  const removeElement = (element: GeoObjectLike): void => {
    try {
      attrs.geometryRestrictionsManager?.stopWatching?.(element.getGeometry?.())
    } catch {
      // Слежка — вспомогательная: её сбой не должен срывать отмену
    }
    relation.removeGeoObject?.(element)
    drawn.remove?.(element)
  }

  const command: EditorCommand = {
    apply: () => {
      const added: GeoObjectLike[] = []
      try {
        for (const element of elements) {
          addElement(element)
          added.push(element)
        }
      } catch (error: unknown) {
        for (const element of [...added].reverse()) {
          try {
            removeElement(element)
          } catch {
            // Откат остальных частей продолжаем
          }
        }
        throw error
      }
    },
    undo: () => {
      for (const element of [...elements].reverse()) {
        try {
          removeElement(element)
        } catch {
          // Одна сломанная часть не должна оставлять остальные в контуре
        }
      }
    },
    redo: () => {
      for (const element of elements) addElement(element)
    },
  }

  try {
    commands.apply(command)
    return 'ok'
  } catch {
    return 'failed'
  }
}

/** Собирает мост к активности редактора; `null`, если это не редактор. */
export const createClipboardEditorBridge = (activity: unknown): ClipboardEditor | null => {
  if (!activity || typeof activity !== 'object') return null
  const candidate = activity as ActivityLike
  if (typeof candidate.onViewAttrsRequest !== 'function') return null

  const getScope = (): ClipboardScope | null => readScope(candidate, readAttrs(candidate))

  const getParts = (): ClipboardPart[] => {
    const attrs = readAttrs(candidate)
    const scope = readScope(candidate, attrs)
    if (!attrs || !scope) return []

    if (scope === 'elements') return readElementParts(attrs)

    const geometry = readObjectGeometry(candidate, attrs)
    return geometryToParts(readGeometryType(geometry), readCoordinates(geometry)) ?? []
  }

  const canPaste = (): boolean => {
    const attrs = readAttrs(candidate)
    const scope = readScope(candidate, attrs)
    if (!attrs || !scope) return false
    if (!findCommandManager(candidate)) return false
    if (scope === 'elements') return canAddElements(candidate, attrs)
    return typeof attrs.onChangeCoords === 'function'
  }

  const applyPaste = (
    parts: readonly ClipboardPart[],
    shift?: Partial<MetersShift>,
  ): ClipboardActionResult => {
    const attrs = readAttrs(candidate)
    const scope = readScope(candidate, attrs)
    if (!attrs || !scope || parts.length === 0) return 'unavailable'

    const commands = findCommandManager(candidate)
    if (!commands) return 'unavailable'

    if (scope === 'geometry') {
      const geometry = readObjectGeometry(candidate, attrs)
      if (!geometry || typeof attrs.onChangeCoords !== 'function') return 'unavailable'
      const type = readGeometryType(geometry)
      const coordinates = partsToGeometryCoordinates(type, parts)
      if (coordinates === null) return 'unavailable'
      const next = shiftGeometryCoordinates(coordinates, type, shift)
      const command = captureCommand(commands, () => attrs.onChangeCoords?.({ coords: next }))
      if (!command) return 'failed'
      return runSingleCommand(commands, command)
    }

    if (!canAddElements(candidate, attrs)) return 'unavailable'

    const roleId = readElementRoleId(candidate, attrs)
    const categoryId = attrs.elementCategoryId
    const factory = attrs.geoObjectFactory
    const geometryFactory = attrs.geometryFactory
    const drawn = readElementsCollection(attrs)
    const relation = roleId ? readGeoObject(candidate, attrs)?.getSlavesByRole?.(roleId) : null
    if (
      !roleId ||
      !categoryId ||
      typeof factory?.createGeoObject !== 'function' ||
      typeof geometryFactory?.createPolyline !== 'function' ||
      !drawn ||
      !relation
    ) {
      return 'unavailable'
    }

    const lines = parts.filter(
      (part) => part.coordinates.length >= 2 && part.coordinates.every(isFiniteCoordinate),
    )
    if (lines.length === 0) return 'unavailable'

    const anchor = firstCoordinate(lines[0]?.coordinates)
    const delta = readDelta(anchor, shift)

    const elements: GeoObjectLike[] = []
    try {
      for (const part of lines) {
        const coordinates = shiftPartCoordinates(part.coordinates, delta)
        const geometry = geometryFactory.createPolyline(coordinates)
        const element = factory.createGeoObject({ categoryId, geometry })
        elements.push(element)
      }
    } catch {
      return 'failed'
    }

    return applyElementAdditions(commands, attrs, relation, drawn, elements)
  }

  const applyDuplicate = (shift?: Partial<MetersShift>): ClipboardActionResult => {
    const attrs = readAttrs(candidate)
    const scope = readScope(candidate, attrs)
    if (!attrs || scope !== 'elements' || !canAddElements(candidate, attrs)) return 'unavailable'
    const parts = readElementParts(attrs)
    if (parts.length === 0) return 'unavailable'
    return applyPaste(parts, shift)
  }

  const applyShift = (shift: Partial<MetersShift>): ClipboardActionResult => {
    const attrs = readAttrs(candidate)
    const scope = readScope(candidate, attrs)
    if (!attrs || !scope) return 'unavailable'

    const dx = Number.isFinite(shift.dx) ? Number(shift.dx) : 0
    const dy = Number.isFinite(shift.dy) ? Number(shift.dy) : 0
    if (dx === 0 && dy === 0) return 'unavailable'

    const commands = findCommandManager(candidate)
    if (!commands) return 'unavailable'

    if (scope === 'elements') {
      if (typeof attrs.onChangeElementCoords !== 'function') return 'unavailable'
      const elements = readElements(readElementsCollection(attrs))
      if (elements.length === 0) return 'unavailable'

      const first = elements[0]
      const firstGeometry = readGeometry(first)
      const anchor = firstCoordinate(readCoordinates(firstGeometry))
      const delta = readDelta(anchor, { dx, dy })
      if (delta[0] === 0 && delta[1] === 0) return 'unavailable'

      const captured: EditorCommand[] = []
      for (const element of elements) {
        const geometry = readGeometry(element)
        const coordinates = readCoordinates(geometry)
        if (coordinates === null) return 'unavailable'
        const type = readGeometryType(geometry)
        const next = translateByDelta(coordinates, delta, type)
        const command = captureCommand(commands, () => attrs.onChangeElementCoords?.(element, next))
        if (!command) return 'failed'
        captured.push(command)
      }
      return runCapturedCommands(commands, captured)
    }

    if (typeof attrs.onChangeCoords !== 'function') return 'unavailable'
    const geometry = readObjectGeometry(candidate, attrs)
    const coordinates = readCoordinates(geometry)
    if (coordinates === null) return 'unavailable'
    const type = readGeometryType(geometry)
    const next = shiftGeometryCoordinates(coordinates, type, { dx, dy })
    const command = captureCommand(commands, () => attrs.onChangeCoords?.({ coords: next }))
    if (!command) return 'failed'
    return runSingleCommand(commands, command)
  }

  return {
    getScope,

    getCategoryId: () => {
      try {
        const categoryId = readGeoObject(candidate, readAttrs(candidate))?.getCategoryId?.()
        return typeof categoryId === 'string' && categoryId ? categoryId : null
      } catch {
        return null
      }
    },

    getParts,

    canCopy: () => getParts().length > 0,

    canPaste,

    canDuplicate: () => {
      const attrs = readAttrs(candidate)
      return Boolean(
        attrs &&
          readScope(candidate, attrs) === 'elements' &&
          canAddElements(candidate, attrs) &&
          readElementParts(attrs).length > 0 &&
          findCommandManager(candidate),
      )
    },

    canShift: () => {
      const attrs = readAttrs(candidate)
      const scope = readScope(candidate, attrs)
      if (!attrs || !scope || !findCommandManager(candidate)) return false
      if (scope === 'elements') {
        return (
          typeof attrs.onChangeElementCoords === 'function' &&
          readElements(readElementsCollection(attrs)).length > 0
        )
      }
      return (
        typeof attrs.onChangeCoords === 'function' &&
        readCoordinates(readObjectGeometry(candidate, attrs)) !== null
      )
    },

    applyPaste,
    applyDuplicate,
    applyShift,
  }
}

export { cloneParts, shiftPartCoordinates }
