/**
 * Связка заливки с выделением объектов в редакторе Народной карты.
 *
 * Редактор открывает «активности» на каждый выбранный объект: карточку,
 * выбор контура, редактор топологии. Активность отдаёт `geoObject` и карту,
 * а геометрия может лежать как в самом объекте, так и в его частях-потомках.
 * Контроллер запоминает только активности подходящих категорий и пересобирает
 * слой заливки при их запуске, остановке и изменении.
 */
import { installActivityHook } from '@/lib/cut/editor_access'
import { observeWebpackModules } from '@/lib/nmaps_webpack_module_observer'
import {
  createDefaultSelectionFillSettings,
  normalizeSelectionFillSettings,
  resolveSelectionFillCategory,
  type SelectionFillCategory,
  type SelectionFillSettings,
} from './core'
import {
  buildFillPolygons,
  collectClosedRings,
  hasLineGeometry,
  type LineCoordinates,
  readCollectionItems,
  readSlaveObjectsByRole,
  uniqueClosedRings,
} from './geometry'
import {
  createSelectionFillOverlay,
  type OverlayMapLike,
  type OverlayPolygon,
  type SelectionFillOverlay,
} from './overlay'

type ActivityLike = {
  onViewAttrsRequest?: () => unknown
  params?: Record<string, unknown>
  updateView?: (...args: unknown[]) => unknown
}

type ViewAttrsLike = {
  geoObject?: unknown
  map?: unknown
  elementCategoryId?: unknown
  contourRoleId?: unknown
  elements?: unknown
  editableElements?: unknown
  nonEditableElements?: unknown
}

type GeoObjectServiceLike = {
  getGeoObject?: (params: { id: string | number }) => unknown
}

type ObserveWebpackModulesFn = (
  globalObject: Record<string, unknown>,
  chunkName: string,
  onModule: (exports: unknown, moduleId: string) => void,
) => () => void

type ModelListener = {
  un?: (event: string, handler: () => void) => unknown
}

type TrackedActivity = {
  activity: ActivityLike
  lastMap: OverlayMapLike | null
  contourRoleId: string | null
  observed: Map<object, ModelListener>
  handleChange: () => void
  originalUpdateView?: (...args: unknown[]) => unknown
  wrappedUpdateView?: (...args: unknown[]) => unknown
}

export type SelectionFillControllerOptions = {
  /** Подмена ymaps в тестах. */
  getYmaps?: () => unknown
  /** Подписка на модули НЯК; подменяется в тестах. */
  observe?: ObserveWebpackModulesFn
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const safeCall = <T>(action: () => T): T | null => {
  try {
    return action()
  } catch {
    return null
  }
}

const readAttrs = (activity: ActivityLike): ViewAttrsLike | null => {
  try {
    const attrs = activity.onViewAttrsRequest?.()
    return isRecord(attrs) ? (attrs as ViewAttrsLike) : null
  } catch {
    return null
  }
}

const readGeoObject = (activity: ActivityLike, attrs: ViewAttrsLike | null): unknown => {
  if (isRecord(attrs?.geoObject)) return attrs.geoObject
  const fromParams = activity.params?.geoObject
  return isRecord(fromParams) ? fromParams : null
}

const readCategoryId = (geoObject: unknown): string | null => {
  if (!isRecord(geoObject)) return null
  const categoryId = safeCall(() => {
    const getCategoryId = (geoObject as { getCategoryId?: () => unknown }).getCategoryId
    return typeof getCategoryId === 'function' ? getCategoryId.call(geoObject) : null
  })
  return typeof categoryId === 'string' && categoryId ? categoryId : null
}

type GeoObjectId = string | number

const readGeoObjectId = (geoObject: unknown): GeoObjectId | null => {
  if (!isRecord(geoObject)) return null
  const id = safeCall(() => {
    const getId = (geoObject as { getId?: () => unknown }).getId
    return typeof getId === 'function' ? getId.call(geoObject) : null
  })
  if (typeof id === 'string' && id) return id
  if (typeof id === 'number' && Number.isFinite(id)) return id
  return null
}

const readContourRoleId = (activity: ActivityLike, attrs: ViewAttrsLike | null): string | null => {
  const fromAttrs = attrs?.contourRoleId
  if (typeof fromAttrs === 'string' && fromAttrs) return fromAttrs
  const fromParams = activity.params?.contourRoleId
  return typeof fromParams === 'string' && fromParams ? fromParams : null
}

/**
 * Ищет сервис редактора, который умеет догрузить объект контура по id.
 *
 * У активности он лежит в минифицированном поле, поэтому узнаём по методу
 * `getGeoObject`: имя поля в бандле нестабильно, а метод входит в контракт
 * редактора. Нужен для объектов с несколькими контурами: в режиме выбора
 * контура дочерние контуры приходят без геометрии и загружаются по клику.
 */
const findGeoObjectService = (activity: unknown): GeoObjectServiceLike | null => {
  const visited = new Set<object>()
  const search = (value: unknown, depth: number): GeoObjectServiceLike | null => {
    if (!isRecord(value) || visited.has(value) || depth > 2) return null
    visited.add(value)
    const getGeoObject = (value as { getGeoObject?: unknown }).getGeoObject
    if (typeof getGeoObject === 'function') return value as GeoObjectServiceLike

    for (const key of Object.keys(value)) {
      const child = safeCall(() => (value as Record<string, unknown>)[key])
      const found = search(child, depth + 1)
      if (found) return found
    }
    return null
  }
  return search(activity, 0)
}

const readTarget = (
  activity: ActivityLike,
  attrs: ViewAttrsLike | null,
): SelectionFillCategory | null => {
  const geoObject = readGeoObject(activity, attrs)
  const fromGeoObject = resolveSelectionFillCategory(readCategoryId(geoObject))
  if (fromGeoObject) return fromGeoObject

  const fromAttrs = attrs?.elementCategoryId
  if (typeof fromAttrs === 'string') {
    const target = resolveSelectionFillCategory(fromAttrs)
    if (target) return target
  }

  const fromParams = activity.params?.elementCategoryId
  if (typeof fromParams === 'string') {
    return resolveSelectionFillCategory(fromParams)
  }

  return null
}

const readRoots = (activity: ActivityLike, attrs: ViewAttrsLike | null): unknown[] => {
  const roots: unknown[] = []
  const geoObject = readGeoObject(activity, attrs)
  if (geoObject) roots.push(geoObject)

  for (const key of ['elements', 'editableElements', 'nonEditableElements'] as const) {
    const collection = attrs?.[key]
    if (!collection) continue
    roots.push(...readCollectionItems(collection))
  }

  return roots
}

const readOverlayMap = (value: unknown): OverlayMapLike | null => {
  if (!isRecord(value)) return null
  return value as OverlayMapLike
}

export class SelectionFillController {
  private readonly options: SelectionFillControllerOptions
  private readonly overlay: SelectionFillOverlay
  private readonly tracked = new Map<object, TrackedActivity>()
  private settings: SelectionFillSettings = createDefaultSelectionFillSettings()
  private cleanupHook: (() => void) | null = null
  private stopped = false
  private scheduledFrame: number | null = null
  private scheduledByAnimationFrame = false
  private geoObjectService: GeoObjectServiceLike | null = null
  private readonly loadedContours = new Map<string, object>()
  private readonly requestedContours = new Set<string>()

  constructor(options: SelectionFillControllerOptions = {}) {
    this.options = options
    this.overlay = createSelectionFillOverlay(options.getYmaps)
  }

  /** Подписывается на активности редактора. Возвращает очистку. */
  public start(): () => void {
    this.stop()
    this.stopped = false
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
    return () => this.stop()
  }

  /** Снимает слушатели и убирает заливку с карты. */
  public stop(): void {
    this.stopped = true
    this.cancelScheduledRefresh()
    for (const activity of [...this.tracked.keys()]) {
      this.detachActivity(activity)
    }
    this.cleanupHook?.()
    this.cleanupHook = null
    this.loadedContours.clear()
    this.requestedContours.clear()
    this.overlay.clear()
  }

  /** Применяет настройки из панели и сразу перерисовывает заливку. */
  public setSettings(settings: SelectionFillSettings): void {
    this.settings = normalizeSelectionFillSettings(settings)
    this.refresh()
  }

  /**
   * Берёт активность под наблюдение, если её объект относится к заливке.
   *
   * Возвращает `true`, если активность подошла. Публичный метод нужен тестам
   * и не зависит от webpack-хука.
   */
  public attachActivity(activity: unknown): boolean {
    if (!isRecord(activity)) return false
    if (this.tracked.has(activity)) return true

    const candidate = activity as ActivityLike
    const attrs = readAttrs(candidate)
    const target = readTarget(candidate, attrs)
    if (!target) return false

    const record: TrackedActivity = {
      activity: candidate,
      lastMap: readOverlayMap(attrs?.map),
      contourRoleId: readContourRoleId(candidate, attrs),
      observed: new Map(),
      handleChange: () => {
        this.scheduleRefresh()
      },
    }

    if (!this.geoObjectService) {
      this.geoObjectService = findGeoObjectService(candidate)
    }
    this.patchUpdateView(record)
    this.tracked.set(activity, record)
    this.refresh()
    return true
  }

  /** Убирает активность из наблюдения и перерисовывает слой. */
  public detachActivity(activity: unknown): void {
    if (!isRecord(activity)) return
    const record = this.tracked.get(activity)
    if (!record) return

    this.tracked.delete(activity)
    this.restoreUpdateView(record)
    for (const [node, listener] of record.observed) {
      try {
        listener.un?.call(node, 'change', record.handleChange)
      } catch {
        // Модель могла быть уничтожена вместе с редактором
      }
    }
    record.observed.clear()
    this.refresh()
  }

  /** Пересобирает полигоны по текущим активностям. */
  public refresh(): void {
    if (!this.settings.enabled) {
      this.overlay.clear()
      return
    }

    const allRings: LineCoordinates[] = []
    let map: OverlayMapLike | null = null

    for (const record of this.tracked.values()) {
      const attrs = readAttrs(record.activity)
      if (!attrs) continue

      const nextMap = readOverlayMap(attrs.map) ?? record.lastMap
      if (nextMap) {
        record.lastMap = nextMap
        map = nextMap
      }

      const roots = readRoots(record.activity, attrs)
      const contourRoleId = record.contourRoleId ?? readContourRoleId(record.activity, attrs)
      record.contourRoleId = contourRoleId
      if (contourRoleId) {
        const root = readGeoObject(record.activity, attrs)
        for (const contour of readSlaveObjectsByRole(root, contourRoleId)) {
          const id = readGeoObjectId(contour)
          if (id !== null) {
            const loaded = this.loadedContours.get(String(id))
            if (loaded) {
              roots.push(loaded)
            } else if (!hasLineGeometry(contour)) {
              this.requestContour(id)
            }
          }
          roots.push(contour)
        }
      }

      const rings = collectClosedRings(roots, {
        onNode: (node) => this.observeNode(record, node),
      })
      if (rings.length === 0) continue
      allRings.push(...rings)
    }

    if (!map) {
      this.overlay.clear()
      return
    }

    const polygons: OverlayPolygon[] = buildFillPolygons(uniqueClosedRings(allRings)).map(
      (polygon) => ({
        outer: polygon.outer,
        holes: polygon.holes,
        color: this.settings.color,
      }),
    )

    this.overlay.show(map, polygons)
  }

  /** Догружает контур объекта, если редактор отдал его без геометрии. */
  private requestContour(contourId: GeoObjectId): void {
    const key = String(contourId)
    if (this.stopped || this.requestedContours.has(key)) return
    const service = this.geoObjectService
    if (!service || typeof service.getGeoObject !== 'function') return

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

  private patchUpdateView(record: TrackedActivity): void {
    const updateView = record.activity.updateView
    if (typeof updateView !== 'function') return

    const wrapped = function (this: unknown, ...args: unknown[]): unknown {
      const result = Reflect.apply(updateView, this, args)
      record.handleChange()
      return result
    }

    try {
      record.activity.updateView = wrapped
      record.originalUpdateView = updateView
      record.wrappedUpdateView = wrapped
    } catch {
      // Метод мог быть readonly: тогда остаётся подписка на модели
    }
  }

  private restoreUpdateView(record: TrackedActivity): void {
    if (
      record.originalUpdateView &&
      record.wrappedUpdateView &&
      record.activity.updateView === record.wrappedUpdateView
    ) {
      record.activity.updateView = record.originalUpdateView
    }
  }

  private observeNode(record: TrackedActivity, node: object): void {
    if (record.observed.has(node)) return
    const candidate = node as {
      on?: (event: string, handler: () => void) => unknown
      un?: (event: string, handler: () => void) => unknown
    }
    if (typeof candidate.on !== 'function' || typeof candidate.un !== 'function') return

    try {
      candidate.on('change', record.handleChange)
      record.observed.set(node, candidate)
    } catch {
      // Наблюдение за моделью — вспомогательное: слой обновится при updateView
    }
  }

  private scheduleRefresh(): void {
    if (this.stopped || this.scheduledFrame !== null) return

    const run = (): void => {
      this.scheduledFrame = null
      if (!this.stopped) this.refresh()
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
}

export const createSelectionFillController = (
  options: SelectionFillControllerOptions = {},
): SelectionFillController => new SelectionFillController(options)
