/**
 * Адаптер обнаружения и перехвата карты ymaps на странице Народной карты.
 */

import { isValidMapView } from '@/lib/nmaps/projection'
import { notifyNmapsBoundsChange } from '@/lib/nmaps_bounds_notify'

export type YmapsMapLike = {
  getCenter: () => [number, number]
  getZoom: () => number
  events: {
    add: (event: string, handler: (...args: unknown[]) => void) => void
    remove: (event: string, handler: (...args: unknown[]) => void) => void
  }
}

type YmapsModulesLike = {
  require: (
    modules: string[],
    successCallback: (MapConstructor: unknown) => void,
    errorCallback?: () => void,
  ) => void
}

type YmapsGlobal = {
  Map?: new (...args: unknown[]) => YmapsMapLike
  ready?: (callback: () => void) => void
  modules?: YmapsModulesLike
}

export type YmapsMapWithContainer = {
  container?: { fitToViewport?: () => void }
}

const HOOKED_MAP_PROTO_KEY = '__nmaps_proto_hooked__'
const MAP_LISTENERS_KEY = '__nmaps_map_listeners__'
const SHARED_ACTIVE_MAP_KEY = '__nmapActiveMapInstance__'

type MapInstanceListener = (map: YmapsMapLike) => void

/**
 * Прототип карты общий для всех MAIN-скриптов страницы, поэтому слушателей
 * может быть несколько. Первый вызов навешивает перехват, остальные просто
 * добавляются в общий список.
 */
export const hookYmapsModuleMap = (ymaps: unknown, onInstance: MapInstanceListener): boolean => {
  if (!isNonNullObject(ymaps)) return false
  const candidate = ymaps as YmapsGlobal
  const modules = candidate.modules
  if (!modules || typeof modules.require !== 'function') return false

  try {
    modules.require(['Map'], (MapConstructor: unknown) => {
      if (!MapConstructor || typeof MapConstructor !== 'function') return
      const proto = (MapConstructor as { prototype?: Record<string, unknown> }).prototype
      if (!proto) return

      const existing = proto[MAP_LISTENERS_KEY] as Set<MapInstanceListener> | undefined
      if (proto[HOOKED_MAP_PROTO_KEY] && existing) {
        existing.add(onInstance)
        return
      }

      const listeners = new Set<MapInstanceListener>([onInstance])
      proto[HOOKED_MAP_PROTO_KEY] = true
      proto[MAP_LISTENERS_KEY] = listeners

      const handleInstance = (instance: unknown): void => {
        if (!isYmapsMapLike(instance)) return
        for (const listener of listeners) {
          listener(instance)
        }
      }

      // Перехватываем только безопасные геттеры, не трогая конструктор и приватные методы
      const safeMethods = ['getZoom', 'getCenter'] as const

      for (const methodName of safeMethods) {
        const origMethod = proto[methodName]
        if (typeof origMethod === 'function') {
          proto[methodName] = function (this: unknown, ...args: unknown[]) {
            handleInstance(this)
            return Reflect.apply(origMethod as (...a: unknown[]) => unknown, this, args)
          }
        }
      }
    })
    return true
  } catch {
    return false
  }
}

/**
 * Активный экземпляр карты, найденный любым MAIN-скриптом расширения.
 *
 * Народная карта создаёт карту внутри своих модулей, и перехват конструктора
 * в одном скрипте не виден остальным. Общий слот на `globalThis` избавляет
 * каждый MAIN-скрипт от собственного перехвата.
 */
export const getSharedActiveMap = (): YmapsMapLike | null => {
  if (typeof globalThis === 'undefined') return null
  const candidate = (globalThis as unknown as Record<string, unknown>)[SHARED_ACTIVE_MAP_KEY]
  return isYmapsMapLike(candidate) ? candidate : null
}

export const setSharedActiveMap = (map: YmapsMapLike | null): void => {
  if (typeof globalThis === 'undefined') return
  const record = globalThis as unknown as Record<string, unknown>
  if (map) {
    record[SHARED_ACTIVE_MAP_KEY] = map
  } else {
    delete record[SHARED_ACTIVE_MAP_KEY]
  }
}

export const isNonNullObject = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null
}

export const hasYmapsEventsAdd = (record: Record<string, unknown>): boolean => {
  const events = record.events
  return isNonNullObject(events) && typeof events.add === 'function'
}

export const isYmapsMapLike = (value: unknown): value is YmapsMapLike => {
  return (
    isNonNullObject(value) &&
    typeof value.getCenter === 'function' &&
    typeof value.getZoom === 'function' &&
    hasYmapsEventsAdd(value)
  )
}

export const findMapInElement = (element: Element): YmapsMapLike | null => {
  for (const key in element) {
    try {
      const value = (element as unknown as Record<string, unknown>)[key]
      if (isYmapsMapLike(value)) {
        return value
      }
    } catch {
      // Ignored cross-origin or illegal invocation errors
    }
  }
  return null
}

const findMapInSelector = (selector: string): YmapsMapLike | null => {
  const elements = document.querySelectorAll(selector)
  for (let index = 0; index < elements.length; index += 1) {
    const candidate = findMapInElement(elements[index])
    if (candidate) {
      return candidate
    }
  }
  return null
}

const findMapInstanceFromDom = (): YmapsMapLike | null => {
  const selectors = [
    "[class*='ymaps-2'][class*='-map']",
    "[class*='ymaps'][class*='map']",
    '.ymaps-map',
    '.nk-map *',
    '[class*="ymaps"]',
  ]

  for (const selector of selectors) {
    const candidate = findMapInSelector(selector)
    if (candidate) {
      return candidate
    }
  }

  return null
}

const findMapFromGlobalYmaps = (): YmapsMapLike | null => {
  const windowRecord = globalThis as unknown as Record<string, unknown>
  const ymaps = windowRecord.ymaps as YmapsGlobal | undefined
  if (ymaps) {
    return findMapInstanceFromDom()
  }
  return null
}

export const findActiveMap = (): YmapsMapLike | null => {
  return findMapFromGlobalYmaps() ?? findMapInstanceFromDom()
}

export const subscribeToMapEvents = (map: YmapsMapLike): void => {
  const handleBoundsChange = (): void => {
    try {
      const center = map.getCenter()
      const zoom = map.getZoom()
      if (isValidMapView(center, zoom)) {
        notifyNmapsBoundsChange({
          latitude: center[1],
          longitude: center[0],
          zoom,
        })
      }
    } catch (e: unknown) {
      console.debug(e)
    }
  }

  map.events.add('boundschange', handleBoundsChange)
  map.events.add('actiontick', handleBoundsChange)
}
