/**
 * Связка измерителя площади с редактором Народной карты.
 *
 * Кнопка живёт над нативной кнопкой линейки. В активном режиме инструмент
 * показывает площадь выбранного/открытого объекта: полигона или замкнутого
 * линейного контура. Клики по карте не перехватываются, чтобы редактор мог
 * спокойно выделять объекты. Кнопку можно скрыть в настройках расширения.
 */
import { installActivityHook } from '@/lib/cut/editor_access'
import type { Locale, TranslateFn } from '@/lib/i18n'
import { observeWebpackModules } from '@/lib/nmaps_webpack_module_observer'
import { readCollectionItems, readSlaveObjectsByRole } from '@/lib/selection_fill/geometry'
import {
  ensureAreaMeasureButton,
  getAreaMeasureButton,
  removeAreaMeasureButton,
  setAreaMeasureButtonActive,
} from './button'
import { formatAreaValue, formatPerimeterValue } from './format'
import {
  type AreaMapLike,
  type AreaPolygon,
  collectAreaPolygons,
  readAreaRoots,
  totalAreaM2,
  totalPerimeterM,
  unwrapAreaMap,
} from './geometry'
import { createAreaMeasureOverlay } from './overlay'
import {
  ensureAreaMeasureStyles,
  hideAreaMeasureMessage,
  removeAreaMeasureMessage,
  showAreaMeasureMessage,
} from './ui'

type AreaMeasureControllerOptions = {
  getTranslator: () => TranslateFn
  /** Язык форматирования чисел; по умолчанию — русский. */
  getLocale?: () => Locale
  /** Подписка на модули НЯК; подменяется в тестах. */
  observe?: (
    globalObject: Record<string, unknown>,
    chunkName: string,
    onModule: (exports: unknown, moduleId: string) => void,
  ) => () => void
  /** Подмена ymaps в тестах. */
  getYmaps?: () => unknown
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const readAttrs = (activity: unknown): Record<string, unknown> | null => {
  if (!isRecord(activity)) return null
  try {
    const getter = activity.onViewAttrsRequest
    if (typeof getter !== 'function') return null
    const attrs = getter.call(activity)
    return isRecord(attrs) ? attrs : null
  } catch {
    return null
  }
}

type GeoObjectServiceLike = {
  getGeoObject?: (params: { id: string | number }) => unknown
  getContourTopologyByBounds?: (params: { id: string | number; bbox: number[] }) => unknown
}

type GeoObjectId = string | number

const toFiniteNumber = (value: unknown): number | null => {
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** Приводит границы объекта к плоскому виду `[minX, minY, maxX, maxY]`. */
const normalizeBounds = (value: unknown): number[] | null => {
  if (!Array.isArray(value)) return null

  let flat: unknown[] | null = null
  if (value.length === 4 && value.every((item) => !Array.isArray(item))) {
    flat = value
  } else if (value.length === 2 && Array.isArray(value[0]) && Array.isArray(value[1])) {
    flat = [value[0][0], value[0][1], value[1][0], value[1][1]]
  }
  if (!flat) return null

  const minX = toFiniteNumber(flat[0])
  const minY = toFiniteNumber(flat[1])
  const maxX = toFiniteNumber(flat[2])
  const maxY = toFiniteNumber(flat[3])
  if (minX === null || minY === null || maxX === null || maxY === null) return null
  if (minX > maxX || minY > maxY) return null

  // Небольшой запас, чтобы элементы на самой границе объекта тоже попали в выборку.
  const margin = 1e-7
  return [minX - margin, minY - margin, maxX + margin, maxY + margin]
}

const readGeoObjectBounds = (node: unknown): number[] | null => {
  if (!isRecord(node)) return null
  try {
    const getter = node.getBounds
    if (typeof getter !== 'function') return null
    return normalizeBounds(getter.call(node))
  } catch {
    return null
  }
}

/** Активность редактора топологии контура: у неё есть элементы и узлы. */
const hasContourElements = (attrs: Record<string, unknown>): boolean => {
  if (!attrs.elements) return false
  if (!Array.isArray(attrs.elements) && !isRecord(attrs.elements)) return false
  return (
    isRecord(attrs.junctions) ||
    (typeof attrs.elementRoleId === 'string' && attrs.elementRoleId !== '') ||
    (typeof attrs.elementCategoryId === 'string' && attrs.elementCategoryId !== '')
  )
}

const readTopologyElements = (result: unknown): unknown[] => {
  if (Array.isArray(result)) return result
  if (!isRecord(result)) return []
  return readCollectionItems(result.linearElements)
}

const readGeoObject = (
  activity: Record<string, unknown>,
  attrs: Record<string, unknown> | null,
): unknown => {
  const fromAttrs = attrs?.geoObject
  if (isRecord(fromAttrs)) return fromAttrs
  const params = isRecord(activity.params) ? activity.params : null
  return isRecord(params?.geoObject) ? params.geoObject : null
}

const readContourRoleId = (
  activity: Record<string, unknown>,
  attrs: Record<string, unknown> | null,
): string | null => {
  const fromAttrs = attrs?.contourRoleId
  if (typeof fromAttrs === 'string' && fromAttrs) return fromAttrs
  const params = isRecord(activity.params) ? activity.params : null
  const fromParams = params?.contourRoleId
  return typeof fromParams === 'string' && fromParams ? fromParams : null
}

const readGeoObjectId = (geoObject: unknown): GeoObjectId | null => {
  if (!isRecord(geoObject)) return null
  try {
    const getter = geoObject.getId
    if (typeof getter !== 'function') return null
    const id = getter.call(geoObject)
    if (typeof id === 'string' && id) return id
    if (typeof id === 'number' && Number.isFinite(id)) return id
  } catch {
    // Модель могла быть уничтожена
  }
  return null
}

const findGeoObjectService = (activity: unknown): GeoObjectServiceLike | null => {
  const visited = new Set<object>()
  const search = (value: unknown, depth: number): GeoObjectServiceLike | null => {
    if (!isRecord(value) || visited.has(value) || depth > 2) return null
    visited.add(value)
    if (typeof value.getGeoObject === 'function') return value as GeoObjectServiceLike
    for (const key of Object.keys(value)) {
      try {
        const found = search(value[key], depth + 1)
        if (found) return found
      } catch {
        // Свойство могло быть недоступно
      }
    }
    return null
  }
  return search(activity, 0)
}

export class AreaMeasureController {
  private readonly options: AreaMeasureControllerOptions
  private readonly overlay: ReturnType<typeof createAreaMeasureOverlay>
  private enabled = true
  private active = false
  private readonly tracked = new Set<unknown>()
  private lastMap: AreaMapLike | null = null
  private polygons: AreaPolygon[] = []
  private observer: MutationObserver | null = null
  private cleanupHook: (() => void) | null = null
  private keyHandler: ((event: KeyboardEvent) => void) | null = null
  private stopped = false
  private geoObjectService: GeoObjectServiceLike | null = null
  private readonly loadedContours = new Map<string, unknown>()
  private readonly loadedTopologies = new Map<string, unknown[]>()
  private readonly requestedContours = new Set<string>()
  private readonly patchedUpdateViews = new Map<
    object,
    { original: (...args: unknown[]) => unknown; wrapped: (...args: unknown[]) => unknown }
  >()
  private scheduledFrame: number | null = null
  private scheduledByAnimationFrame = false

  constructor(options: AreaMeasureControllerOptions) {
    this.options = options
    this.overlay = createAreaMeasureOverlay(options.getYmaps)
  }

  /** Подписывается на активности редактора и следит за кнопкой в DOM. */
  public start(): () => void {
    this.stop()
    this.stopped = false
    ensureAreaMeasureStyles()
    this.cleanupHook = installActivityHook(
      {
        onStart: (activity) => {
          this.attachActivity(activity)
        },
        onStop: (activity) => {
          this.detachActivity(activity)
        },
      },
      { observe: this.options.observe ?? observeWebpackModules },
    )
    this.observer = new MutationObserver(() => this.syncButton())
    this.observer.observe(document.documentElement, { childList: true, subtree: true })
    this.syncButton()
    return () => this.stop()
  }

  public stop(): void {
    this.stopped = true
    this.setActive(false)
    this.cancelScheduledRefresh()
    for (const activity of [...this.tracked]) {
      if (isRecord(activity)) this.restoreUpdateView(activity)
    }
    this.tracked.clear()
    this.patchedUpdateViews.clear()
    this.observer?.disconnect()
    this.observer = null
    this.cleanupHook?.()
    this.cleanupHook = null
    this.polygons = []
    this.lastMap = null
    this.geoObjectService = null
    this.loadedContours.clear()
    this.loadedTopologies.clear()
    this.requestedContours.clear()
    removeAreaMeasureButton()
    removeAreaMeasureMessage()
    this.overlay.clear()
  }

  /** Включает/выключает показ кнопки в настройках расширения. */
  public setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!enabled) {
      this.polygons = []
      this.setActive(false)
      hideAreaMeasureMessage()
      this.overlay.clear()
    }
    this.syncButton()
  }

  public isEnabled(): boolean {
    return this.enabled
  }

  public isActive(): boolean {
    return this.active
  }

  /** Реагирует на запуск активности редактора. */
  public attachActivity(activity: unknown): boolean {
    const attrs = readAttrs(activity)
    if (!attrs) return false

    this.tracked.add(activity)
    if (isRecord(activity)) {
      this.patchUpdateView(activity)
      if (!this.geoObjectService) {
        this.geoObjectService = findGeoObjectService(activity)
      }
    }
    const map = unwrapAreaMap(attrs.map)
    if (map) this.lastMap = map
    this.refreshObjectArea()
    return true
  }

  public detachActivity(activity: unknown): void {
    if (!this.tracked.delete(activity)) return
    if (isRecord(activity)) this.restoreUpdateView(activity)
    this.refreshObjectArea()
  }

  /** Переключает режим измерения. */
  public toggle(): void {
    this.setActive(!this.active)
  }

  private setActive(active: boolean): void {
    if (active === this.active) {
      this.updateButtonState()
      return
    }
    this.active = active
    if (active) {
      this.installKeyHandler()
      this.updatePresentation()
    } else {
      this.removeKeyHandler()
      this.overlay.clear()
      hideAreaMeasureMessage()
    }
    this.updateButtonState()
  }

  private updateButtonState(): void {
    const button = getAreaMeasureButton()
    if (button) setAreaMeasureButtonActive(button, this.active)
  }

  private syncButton(): void {
    if (!this.enabled) {
      removeAreaMeasureButton()
      if (this.active) this.setActive(false)
      return
    }

    const translate = this.options.getTranslator()
    const button = ensureAreaMeasureButton({
      label: translate('areaMeasure.button'),
      onClick: () => this.toggle(),
    })
    if (!button) {
      if (this.active) this.setActive(false)
      return
    }
    this.updateButtonState()
  }

  private refreshObjectArea(): void {
    const roots: unknown[] = []
    for (const activity of this.tracked) {
      if (!isRecord(activity)) continue
      const attrs = readAttrs(activity)
      const activityRoots = readAreaRoots(activity as Parameters<typeof readAreaRoots>[0])
      roots.push(...activityRoots)

      const roleId = readContourRoleId(activity, attrs)
      const root = readGeoObject(activity, attrs)
      if (roleId) {
        for (const contour of readSlaveObjectsByRole(root, roleId)) {
          const id = readGeoObjectId(contour)
          if (id !== null) {
            const key = String(id)
            const topology = this.loadedTopologies.get(key)
            if (topology) {
              roots.push(...topology)
              continue
            }
            const loaded = this.loadedContours.get(key)
            if (loaded) {
              roots.push(loaded)
              continue
            }
            if (collectAreaPolygons([contour]).length === 0) {
              this.requestContour(id, contour, root)
            }
          }
          roots.push(contour)
        }
      }

      // Редактор топологии подгружает линейные части только в пределах
      // видимой области карты. У большого контура с пересечениями часть
      // элементов не попадает в экран, и кольцо не замыкается. Догружаем
      // топологию целиком по границам объекта.
      if (attrs && hasContourElements(attrs) && isRecord(root)) {
        const id = readGeoObjectId(root)
        if (id !== null) {
          const key = String(id)
          const topology = this.loadedTopologies.get(key)
          if (topology) {
            roots.push(...topology)
          } else if (collectAreaPolygons([root]).length === 0) {
            this.requestContour(id, root, root)
          }
        }
      }
    }
    this.polygons = collectAreaPolygons(roots)
    this.updatePresentation()
  }

  /**
   * Догружает контур части, если редактор отдал её без геометрии.
   *
   * У составного контура (несколько прилегающих участков) части приходят
   * лениво. Редактор топологии к тому же отдаёт только элементы в пределах
   * видимой области карты, поэтому для большого контура с пересечениями
   * запрашиваем всю топологию по границам объекта. Если сервис не умеет
   * отдавать топологию, остаётся прежняя догрузка объекта по id.
   */
  private requestContour(contourId: GeoObjectId, contour?: unknown, parent?: unknown): void {
    const key = String(contourId)
    if (this.stopped || this.requestedContours.has(key)) return
    const service = this.geoObjectService
    if (!service) return

    const topologyMethod = service.getContourTopologyByBounds
    const bounds = readGeoObjectBounds(contour) ?? readGeoObjectBounds(parent)
    if (typeof topologyMethod === 'function' && bounds) {
      this.requestedContours.add(key)
      let request: unknown
      try {
        request = topologyMethod.call(service, { id: contourId, bbox: bounds })
      } catch {
        this.requestedContours.delete(key)
        return
      }

      Promise.resolve(request).then(
        (result) => {
          if (this.stopped) return
          const elements = readTopologyElements(result)
          if (elements.length > 0) {
            this.loadedTopologies.set(key, elements)
            this.scheduleRefresh()
          } else {
            this.requestedContours.delete(key)
          }
        },
        () => {
          this.requestedContours.delete(key)
        },
      )
      return
    }

    if (typeof service.getGeoObject !== 'function') return

    this.requestedContours.add(key)
    let request: unknown
    try {
      request = service.getGeoObject.call(service, { id: contourId })
    } catch {
      this.requestedContours.delete(key)
      return
    }

    Promise.resolve(request).then(
      (loaded) => {
        if (this.stopped) return
        if (isRecord(loaded)) {
          this.loadedContours.set(key, loaded)
          this.scheduleRefresh()
        } else {
          this.requestedContours.delete(key)
        }
      },
      () => {
        this.requestedContours.delete(key)
      },
    )
  }

  private patchUpdateView(activity: Record<string, unknown>): void {
    if (this.patchedUpdateViews.has(activity)) return
    const updateView = activity.updateView
    if (typeof updateView !== 'function') return

    const wrapped = (...args: unknown[]): unknown => {
      const result = Reflect.apply(updateView, activity, args)
      this.scheduleRefresh()
      return result
    }
    try {
      activity.updateView = wrapped
      this.patchedUpdateViews.set(activity, {
        original: updateView as (...args: unknown[]) => unknown,
        wrapped,
      })
    } catch {
      // Метод мог быть readonly: остаётся обновление по активностям
    }
  }

  private restoreUpdateView(activity: Record<string, unknown>): void {
    const patch = this.patchedUpdateViews.get(activity)
    if (!patch) return
    if (activity.updateView === patch.wrapped) {
      activity.updateView = patch.original
    }
    this.patchedUpdateViews.delete(activity)
  }

  private scheduleRefresh(): void {
    if (this.stopped || this.scheduledFrame !== null) return
    const run = (): void => {
      this.scheduledFrame = null
      if (!this.stopped) this.refreshObjectArea()
    }
    if (typeof requestAnimationFrame === 'function') {
      this.scheduledByAnimationFrame = true
      this.scheduledFrame = requestAnimationFrame(run)
      return
    }
    this.scheduledByAnimationFrame = false
    this.scheduledFrame = setTimeout(run, 0) as unknown as number
  }

  private cancelScheduledRefresh(): void {
    if (this.scheduledFrame === null) return
    if (this.scheduledByAnimationFrame && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.scheduledFrame)
    } else {
      clearTimeout(this.scheduledFrame)
    }
    this.scheduledFrame = null
  }

  private updatePresentation(): void {
    if (!this.active) return

    this.overlay.show(this.lastMap, { polygons: this.polygons })

    const area = totalAreaM2(this.polygons)
    const perimeter = totalPerimeterM(this.polygons)
    if (area > 0 || perimeter > 0) {
      showAreaMeasureMessage(this.formatResult(area, perimeter))
    } else {
      showAreaMeasureMessage(this.options.getTranslator()('areaMeasure.hint'))
    }
  }

  private formatResult(areaM2: number, perimeterM: number): string {
    const translate = this.options.getTranslator()
    const locale = this.options.getLocale?.() ?? 'ru'
    const formattedArea = formatAreaValue(areaM2, locale)
    const formattedPerimeter = formatPerimeterValue(perimeterM, locale)
    return translate('areaMeasure.result', {
      area: `${formattedArea.value} ${translate(formattedArea.unitKey)}`,
      perimeter: `${formattedPerimeter.value} ${translate(formattedPerimeter.unitKey)}`,
    })
  }

  private installKeyHandler(): void {
    if (this.keyHandler) return
    this.keyHandler = (event) => {
      if (!this.active) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        this.setActive(false)
      }
    }
    document.addEventListener('keydown', this.keyHandler, true)
  }

  private removeKeyHandler(): void {
    if (this.keyHandler) document.removeEventListener('keydown', this.keyHandler, true)
    this.keyHandler = null
  }
}
