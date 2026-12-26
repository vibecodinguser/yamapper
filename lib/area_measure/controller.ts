/**
 * Связка измерителя площади с редактором Народной карты.
 *
 * Кнопка живёт над нативной кнопкой линейки. В активном режиме инструмент
 * показывает площадь выбранного/открытого объекта и позволяет отметить область
 * кликами по карте: двойной клик завершает контур. Результат выводится
 * плашкой поверх карты, а кнопку можно скрыть в настройках расширения.
 */

import { installActivityHook } from '@/lib/cut/editor_access'
import type { Locale, TranslateFn } from '@/lib/i18n'
import { observeWebpackModules } from '@/lib/nmaps_webpack_module_observer'
import {
  ensureAreaMeasureButton,
  getAreaMeasureButton,
  removeAreaMeasureButton,
  setAreaMeasureButtonActive,
} from './button'
import { formatAreaValue } from './format'
import {
  type AreaMapLike,
  type AreaPolygon,
  collectAreaPolygons,
  drawnAreaM2,
  type LineCoordinates,
  readAreaRoots,
  readGeoPointFromPage,
  totalAreaM2,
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

const MAP_SURFACE_SELECTOR = '[class*="events-pane"]'
const DRAG_THRESHOLD_PX = 5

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

const readMapContainer = (map: AreaMapLike): Element | null => {
  try {
    return map.container?.getElement?.() ?? null
  } catch {
    return null
  }
}

const isMapSurfaceTarget = (target: EventTarget | null, map: AreaMapLike): boolean => {
  const container = readMapContainer(map)
  if (!container || !(target instanceof Element)) return false
  const surface = target.closest(MAP_SURFACE_SELECTOR)
  return surface !== null && container.contains(surface)
}

export class AreaMeasureController {
  private readonly options: AreaMeasureControllerOptions
  private readonly overlay: ReturnType<typeof createAreaMeasureOverlay>
  private enabled = true
  private active = false
  private readonly tracked = new Set<unknown>()
  private lastMap: AreaMapLike | null = null
  private polygons: AreaPolygon[] = []
  private drawnPoints: LineCoordinates = []
  private observer: MutationObserver | null = null
  private cleanupHook: (() => void) | null = null
  private keyHandler: ((event: KeyboardEvent) => void) | null = null
  private pressHandler: ((event: MouseEvent) => void) | null = null
  private clickHandler: ((event: MouseEvent) => void) | null = null
  private pressPoint: [number, number] | null = null

  constructor(options: AreaMeasureControllerOptions) {
    this.options = options
    this.overlay = createAreaMeasureOverlay(options.getYmaps)
  }

  /** Подписывается на активности редактора и следит за кнопкой в DOM. */
  public start(): () => void {
    this.stop()
    ensureAreaMeasureStyles()
    this.cleanupHook = installActivityHook(
      {
        onStart: (activity) => {
          this.attachActivity(activity)
        },
        onStop: (activity) => this.detachActivity(activity),
      },
      { observe: this.options.observe ?? observeWebpackModules },
    )
    this.observer = new MutationObserver(() => this.syncButton())
    this.observer.observe(document.documentElement, { childList: true, subtree: true })
    this.syncButton()
    return () => this.stop()
  }

  public stop(): void {
    this.setActive(false)
    this.observer?.disconnect()
    this.observer = null
    this.cleanupHook?.()
    this.cleanupHook = null
    this.tracked.clear()
    this.polygons = []
    this.drawnPoints = []
    this.lastMap = null
    removeAreaMeasureButton()
    removeAreaMeasureMessage()
    this.overlay.clear()
  }

  /** Включает/выключает показ кнопки в настройках расширения. */
  public setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (!enabled) {
      this.drawnPoints = []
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
    const map = unwrapAreaMap(attrs.map)
    if (map) this.lastMap = map
    this.refreshObjectArea()
    return true
  }

  public detachActivity(activity: unknown): void {
    if (!this.tracked.delete(activity)) return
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
      this.installHandlers()
      this.updatePresentation()
    } else {
      this.removeHandlers()
      this.drawnPoints = []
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
      roots.push(...readAreaRoots(activity as Parameters<typeof readAreaRoots>[0]))
    }
    this.polygons = collectAreaPolygons(roots)
    this.updatePresentation()
  }

  private updatePresentation(): void {
    if (!this.active) return

    const translate = this.options.getTranslator()
    if (this.drawnPoints.length >= 3) {
      const area = drawnAreaM2(this.drawnPoints)
      showAreaMeasureMessage(this.formatResult(area))
      this.overlay.show(this.lastMap, { polygons: [], points: this.drawnPoints })
      return
    }

    this.overlay.show(this.lastMap, {
      polygons: this.polygons,
      points: this.drawnPoints,
    })

    if (this.drawnPoints.length > 0) {
      showAreaMeasureMessage(translate('areaMeasure.hint'))
      return
    }

    const area = totalAreaM2(this.polygons)
    if (area > 0) {
      showAreaMeasureMessage(this.formatResult(area))
    } else {
      showAreaMeasureMessage(translate('areaMeasure.hint'))
    }
  }

  private formatResult(areaM2: number): string {
    const translate = this.options.getTranslator()
    const locale = this.options.getLocale?.() ?? 'ru'
    const formatted = formatAreaValue(areaM2, locale)
    const unit = translate(formatted.unitKey)
    return translate('areaMeasure.result', {
      area: `${formatted.value} ${unit}`,
    })
  }

  private installHandlers(): void {
    if (this.keyHandler) return
    this.keyHandler = (event) => {
      if (!this.active) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        this.setActive(false)
      }
    }
    this.pressHandler = (event) => {
      this.pressPoint = [event.clientX, event.clientY]
    }
    this.clickHandler = (event) => this.handleMapClick(event)

    document.addEventListener('keydown', this.keyHandler, true)
    document.addEventListener('pointerdown', this.pressHandler, true)
    document.addEventListener('mousedown', this.pressHandler, true)
    document.addEventListener('click', this.clickHandler, true)
  }

  private removeHandlers(): void {
    if (this.keyHandler) document.removeEventListener('keydown', this.keyHandler, true)
    if (this.pressHandler) {
      document.removeEventListener('pointerdown', this.pressHandler, true)
      document.removeEventListener('mousedown', this.pressHandler, true)
    }
    if (this.clickHandler) document.removeEventListener('click', this.clickHandler, true)
    this.keyHandler = null
    this.pressHandler = null
    this.clickHandler = null
    this.pressPoint = null
  }

  private handleMapClick(event: MouseEvent): void {
    const press = this.pressPoint
    this.pressPoint = null
    if (!this.active || event.button !== 0) return

    const map = this.lastMap
    if (!map) return
    if (!isMapSurfaceTarget(event.target, map)) return

    const moved = press ? Math.hypot(event.clientX - press[0], event.clientY - press[1]) : 0
    if (moved > DRAG_THRESHOLD_PX) return

    // Клик по карте в режиме измерения принадлежит инструменту: редактор не
    // должен снимать выделение или открывать меню вершины.
    event.preventDefault()
    event.stopPropagation()

    // Второй клик двойного клика завершает контур: последняя точка уже была
    // добавлена первым кликом.
    if (event.detail >= 2) {
      this.updatePresentation()
      return
    }

    const geoPoint = readGeoPointFromPage(map, [
      event.clientX + window.scrollX,
      event.clientY + window.scrollY,
    ])
    if (!geoPoint) return

    this.drawnPoints.push(geoPoint)
    this.updatePresentation()
  }
}
