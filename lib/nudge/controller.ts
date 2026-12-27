/**
 * Связка режима сдвига с редактором, тулбаром и клавиатурой.
 *
 * Контроллер — единственное место, где инструмент знает про DOM: ставит кнопку
 * в нативный тулбар, ловит запуск активности редактора, слушает стрелки на
 * время работы режима и убирает всё за собой.
 *
 * Клавиши берутся из DOM: стрелки нужны тогда, когда пользователь смотрит на
 * карту, а не на поле ввода. Поэтому обработчик стоит в фазе перехвата и
 * пропускает события, которые принадлежат полям, меню и диалогам.
 */

import { installActivityHook } from '@/lib/cut/editor_access'
import type { TranslateFn } from '@/lib/i18n'
import { setNativeTooltipText } from '@/lib/native_tooltip'
import { observeWebpackModules } from '@/lib/nmaps_webpack_module_observer'
import { createNudgeBridge, type NudgeEditor } from './bridge'
import {
  ensureNudgeButton,
  findNativeMoveButton,
  findOnMapToolbar,
  getNudgeButton,
  removeNudgeButton,
  setNudgeButtonActive,
  setNudgeButtonDisabled,
} from './button'
import { clearNudgeState, setNudgeState } from './diagnostics'
import { type NudgeDirection, NudgeMode, type NudgeOutcome } from './mode'

type NudgeControllerOptions = {
  getTranslator: () => TranslateFn
  /** Показ сообщения пользователю; подменяется в тестах. */
  onMessage?: (text: string) => void
  /** Подписка на модули НЯК; подменяется в тестах. */
  observe?: (
    globalObject: Record<string, unknown>,
    chunkName: string,
    onModule: (exports: unknown, moduleId: string) => void,
  ) => () => void
}

const DIRECTION_BY_KEY: Record<string, NudgeDirection> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
}

/** Поля, где стрелки принадлежат вводу, а не карте. */
const TYPING_SELECTOR =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"]'

/** Меню и диалоги, поверх которых стрелки листают пункты, а не двигают объект. */
const OVERLAY_SELECTOR = [
  '[role="dialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  '.ymaps-2-1-79-islets_editor-vertex-menu',
].join(', ')

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(TYPING_SELECTOR) !== null

/**
 * Открытый оверлей: видимый и с размерами.
 *
 * В разметке редактора всегда присутствуют скрытые `[role="dialog"]` (модалка
 * `nk-modal`) и пустые контейнеры меню расширения. Проверять только атрибут
 * `hidden` нельзя: модалка гасится через `display: none`, а меню — нулевым
 * размером. Иначе стрелки не работали бы никогда.
 */
const isVisibleOverlay = (element: Element): boolean => {
  if (element.getAttribute('aria-hidden') === 'true') return false
  // Нулевой размер — это скрытый контейнер: в редакторе такие лежат всегда.
  const rects = Array.from(element.getClientRects())
  if (!rects.some((rect) => rect.width > 0 && rect.height > 0)) return false
  try {
    const style = getComputedStyle(element)
    return style.display !== 'none' && style.visibility !== 'hidden'
  } catch {
    return false
  }
}

const hasOpenOverlay = (): boolean => {
  try {
    return Array.from(document.querySelectorAll(OVERLAY_SELECTOR)).some(isVisibleOverlay)
  } catch {
    return false
  }
}

const hasTextSelection = (): boolean => {
  try {
    return (window.getSelection?.()?.toString() ?? '').trim() !== ''
  } catch {
    return false
  }
}

/** Клавиша принадлежит браузеру или системе: Ctrl+←, Alt+← и подобные. */
const hasSystemModifier = (event: KeyboardEvent): boolean =>
  event.ctrlKey || event.metaKey || event.altKey

export class NudgeController {
  private readonly options: NudgeControllerOptions
  private readonly mode: NudgeMode
  /**
   * Активности-кандидаты: редактор открывает их несколько и вложенно, а части
   * контура приходят асинхронно. Поэтому кандидатов запоминаем, а готовность
   * пересчитываем при каждой перерисовке интерфейса.
   */
  private readonly candidates = new Set<unknown>()
  /** Активность, из которой собран текущий редактор. */
  private tracked: unknown = null
  private editor: NudgeEditor | null = null
  /** Клавиши, которые сейчас удерживают: серия заканчивается на последней. */
  private readonly held = new Set<string>()
  private keyDownHandler: ((event: KeyboardEvent) => void) | null = null
  private keyUpHandler: ((event: KeyboardEvent) => void) | null = null
  private blurHandler: (() => void) | null = null
  private observer: MutationObserver | null = null
  private cleanupHook: (() => void) | null = null
  /** Подсказка показывается один раз за открытие редактора. */
  private hintShown = false
  /**
   * Режим включается по умолчанию один раз за открытие объекта. Дальше выбор
   * пользователя (Esc или повторное нажатие кнопки) не перебивается
   * перерисовками тулбара.
   */
  private defaultActivationDone = false

  constructor(options: NudgeControllerOptions) {
    this.options = options
    this.mode = new NudgeMode({
      getEditor: () => this.editor,
    })
  }

  /** Подписывается на активности редактора и следит за тулбаром. Возвращает очистку. */
  public start(): () => void {
    this.stop()

    setNudgeState('loaded')
    // Состояние ставится до установки хука: если модули придут синхронно,
    // `onWrapped` уже не будет перезаписан нулём.
    setNudgeState('hooked:0')

    this.cleanupHook = installActivityHook(
      {
        onStart: (activity) => {
          this.attachActivity(activity)
        },
        onStop: (activity) => this.detachActivity(activity),
      },
      {
        observe: this.options.observe ?? observeWebpackModules,
        onWrapped: (count) => {
          if (!this.tracked) setNudgeState(`hooked:${count}`)
        },
      },
    )

    this.observer = new MutationObserver(() => this.syncButton())
    this.observer.observe(document.documentElement, { childList: true, subtree: true })

    return () => this.stop()
  }

  public stop(): void {
    // Остановка скрипта — не действие пользователя: незавершённую серию
    // записывать в историю редактора поздно, её надо просто забыть.
    this.mode.abort()
    this.setActive(false)
    this.detachEditor()
    this.observer?.disconnect()
    this.observer = null
    this.cleanupHook?.()
    this.cleanupHook = null
    removeNudgeButton()
    clearNudgeState()
  }

  /** Реагирует на запуск активности. */
  public attachActivity(activity: unknown): boolean {
    this.track(activity)
    this.promote()
    this.syncButton()
    return this.editor !== null && this.editor.getUnavailableReason() === null
  }

  /** Реагирует на остановку активности: чужую не трогаем. */
  public detachActivity(activity: unknown): void {
    if (!this.candidates.delete(activity)) return
    if (activity !== this.tracked) return
    this.detachEditor()
  }

  public detachEditor(): void {
    // Редактор закрывается: незавершённую серию некуда записывать.
    this.mode.abort()
    this.setActive(false)
    this.tracked = null
    this.candidates.clear()
    this.editor = null
    this.hintShown = false
    this.defaultActivationDone = false
    removeNudgeButton()
    setNudgeState('idle')
  }

  /** Переключает режим сдвига. */
  public toggle(): void {
    this.setActive(!this.mode.isActive())
  }

  /**
   * Запоминает активность, если она вообще может быть редактором.
   *
   * Готовность здесь не проверяется: на старте топологии части контура ещё не
   * загружены, а у контейнера объекта своей геометрии нет. Кто из кандидатов
   * способен двигать, решает `promote()` при каждой перерисовке.
   */
  private track(activity: unknown): void {
    if (!activity || typeof activity !== 'object') return
    const candidate = activity as { onViewAttrsRequest?: unknown }
    if (typeof candidate.onViewAttrsRequest !== 'function') return
    this.candidates.add(activity)
  }

  /**
   * Выбирает из кандидатов самый способный редактор.
   *
   * Порядок предпочтений:
   * 1. тот, у кого есть и геометрия, и обработчик правки, и менеджер команд;
   * 2. среди остальных — тот, который правит части контура, а не одну геометрию.
   *
   * Без этого «пустой» кандидат (части есть, обработчика нет) вытеснял бы
   * настоящий редактор, и кнопка оставалась бы неактивной.
   */
  private promote(): void {
    let best: { activity: unknown; bridge: NudgeEditor; score: number } | null = null

    for (const activity of [...this.candidates]) {
      const bridge = createNudgeBridge(activity)
      if (!bridge) {
        this.candidates.delete(activity)
        continue
      }
      const scope = bridge.getScope()
      if (!scope) continue
      const ready = bridge.getUnavailableReason() === null
      const score = (ready ? 10 : 0) + (scope === 'elements' ? 2 : 1)
      if (!best || score > best.score) best = { activity, bridge, score }
    }

    if (!best) {
      if (this.tracked !== null) this.defaultActivationDone = false
      this.tracked = null
      this.editor = null
      return
    }

    if (this.tracked !== best.activity) {
      this.defaultActivationDone = false
    }
    this.tracked = best.activity
    this.editor = best.bridge
  }

  private installKeyHandlers(): void {
    if (this.keyDownHandler) return

    this.keyDownHandler = (event) => this.handleKeyDown(event)
    this.keyUpHandler = (event) => this.handleKeyUp(event)
    this.blurHandler = () => {
      // Keyup при потере фокуса может не прийти: серию надо закрыть.
      this.held.clear()
      this.finalizeSeries()
    }

    document.addEventListener('keydown', this.keyDownHandler, true)
    document.addEventListener('keyup', this.keyUpHandler, true)
    window.addEventListener('blur', this.blurHandler)
  }

  private removeKeyHandlers(): void {
    if (this.keyDownHandler) document.removeEventListener('keydown', this.keyDownHandler, true)
    if (this.keyUpHandler) document.removeEventListener('keyup', this.keyUpHandler, true)
    if (this.blurHandler) window.removeEventListener('blur', this.blurHandler)
    this.keyDownHandler = null
    this.keyUpHandler = null
    this.blurHandler = null
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.mode.isActive()) return

    const direction = DIRECTION_BY_KEY[event.key]
    const isEscape = event.key === 'Escape'
    if (!direction && !isEscape) return

    if (isTypingTarget(event.target) || hasOpenOverlay()) return
    if (direction && (hasTextSelection() || hasSystemModifier(event))) return

    // Только теперь клавиша наша: до этого её нельзя глотать, иначе сломаются
    // прокрутка страницы, меню и системные сокращения. Esc тоже гасим: у
    // редактора он означает «прервать редактирование», а здесь — выйти из режима.
    event.preventDefault()
    event.stopPropagation()

    if (isEscape) {
      this.setActive(false)
      return
    }

    this.held.add(event.key)
    this.handleOutcome(this.mode.step(direction, event.shiftKey))
  }

  private handleKeyUp(event: KeyboardEvent): void {
    if (!this.held.delete(event.key)) return
    if (this.held.size > 0) return
    this.finalizeSeries()
  }

  private setActive(active: boolean): void {
    if (active === this.mode.isActive()) {
      if (active) this.updateButtonState()
      return
    }

    if (active) {
      if (!this.editor || this.editor.getUnavailableReason() !== null) return
      this.mode.start()
      this.installKeyHandlers()
    } else {
      this.handleOutcome(this.mode.stop())
      this.held.clear()
      this.removeKeyHandlers()
    }

    this.updateButtonState()
  }

  /** Закрывает серию и после первого успешного сдвига показывает подсказку. */
  private finalizeSeries(): void {
    const outcome = this.mode.finalize()
    if (outcome === 'moved') this.showHint()
    this.handleOutcome(outcome)
  }

  private showHint(): void {
    if (this.hintShown) return
    this.hintShown = true
    this.options.onMessage?.(this.options.getTranslator()('nudge.hint'))
  }

  private updateButtonState(): void {
    const button = getNudgeButton()
    if (!button) return
    const reason = this.editor ? this.editor.getUnavailableReason() : 'nothing'
    setNudgeButtonActive(button, this.mode.isActive())
    setNudgeButtonDisabled(button, reason !== null)
  }

  /**
   * Держит кнопку в тулбаре в согласии с редактором.
   *
   * Инструмент — клавиатурный двойник нативного режима перетаскивания, поэтому
   * кнопки нет там, где нет самого режима: у контура из нескольких частей
   * редактор свою кнопку `drag` не показывает (`$lO()` требует ровно одну
   * часть), и наша там была бы предложением того, чего нет.
   */
  private syncButton(): void {
    // Элементы контура могли догрузиться после запуска активности.
    this.promote()

    const toolbar = findOnMapToolbar()
    const nativeMove = toolbar ? findNativeMoveButton(toolbar) : null

    if (!this.editor || !toolbar || !nativeMove) {
      removeNudgeButton()
      if (this.mode.isActive()) this.setActive(false)
      setNudgeState(!this.editor ? 'idle' : 'disabled:no-native')
      return
    }

    const translate = this.options.getTranslator()
    const label = translate('nudge.button')
    const reason = this.editor.getUnavailableReason()

    // Нечего двигать или нечем отменить: режим больше не может продолжаться.
    if (reason !== null && this.mode.isActive()) this.setActive(false)

    setNudgeState(reason ? `disabled:${reason}` : `ready:${this.editor.getParts().length}`)

    const button = ensureNudgeButton({
      label,
      onClick: () => this.toggle(),
    })
    if (!button) return

    setNativeTooltipText(
      button,
      reason === null ? label : `${label} — ${translate('nudge.unavailable')}`,
    )
    setNudgeButtonDisabled(button, reason !== null)
    setNudgeButtonActive(button, this.mode.isActive())

    if (reason === null && !this.defaultActivationDone) {
      this.defaultActivationDone = true
      this.setActive(true)
    }
  }

  private handleOutcome(outcome: NudgeOutcome): void {
    if (outcome !== 'rejected') return
    this.options.onMessage?.(this.options.getTranslator()('nudge.rejected'))
  }
}
