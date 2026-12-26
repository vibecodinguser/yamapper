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
  readAreaRoots,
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
    this.setActive(false)
    this.observer?.disconnect()
    this.observer = null
    this.cleanupHook?.()
    this.cleanupHook = null
    this.tracked.clear()
    this.polygons = []
    this.lastMap = null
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
      roots.push(...readAreaRoots(activity as Parameters<typeof readAreaRoots>[0]))
    }
    this.polygons = collectAreaPolygons(roots)
    this.updatePresentation()
  }

  private updatePresentation(): void {
    if (!this.active) return

    this.overlay.show(this.lastMap, { polygons: this.polygons })

    const area = totalAreaM2(this.polygons)
    if (area > 0) {
      showAreaMeasureMessage(this.formatResult(area))
    } else {
      showAreaMeasureMessage(this.options.getTranslator()('areaMeasure.hint'))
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
