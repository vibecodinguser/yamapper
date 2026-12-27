/**
 * Буфер геометрии в редакторе Народной карты.
 *
 * Контроллер ставит кнопки в нативный тулбар, следит за активностью редактора,
 * запрашивает буфер у изолированного мира и выполняет операции мостом
 * `createClipboardEditorBridge`. Каждая операция — одна запись в истории
 * редактора; при ошибке хоста изменения откатываются и показывается сообщение.
 */

import { installActivityHook } from '@/lib/cut/editor_access'
import { showEditorMessage } from '@/lib/editor_toast'
import type { TranslateFn } from '@/lib/i18n'
import { observeWebpackModules } from '@/lib/nmaps_webpack_module_observer'
import { postGeometryClipboardWrite, requestGeometryClipboardState } from './bridge'
import {
  CLIPBOARD_COPY_BUTTON_ID,
  CLIPBOARD_DUPLICATE_BUTTON_ID,
  CLIPBOARD_PASTE_BUTTON_ID,
  CLIPBOARD_SHIFT_BUTTON_ID,
  COPY_ICON_SVG,
  DUPLICATE_ICON_SVG,
  ensureClipboardButtons,
  findOnMapToolbar,
  PASTE_ICON_SVG,
  removeAllClipboardButtons,
  SHIFT_ICON_SVG,
  setClipboardButtonDisabled,
} from './button'
import {
  type ClipboardActionResult,
  type ClipboardEditor,
  createClipboardEditorBridge,
} from './editor_bridge'
import type { MetersShift } from './geometry'
import { openShiftPanel, removeShiftPanel } from './panel'
import {
  GEOMETRY_CLIPBOARD_VERSION,
  type GeometryClipboard,
  normalizeGeometryClipboard,
} from './types'

type ObserveFn = (
  globalObject: Record<string, unknown>,
  chunkName: string,
  onModule: (exports: unknown, moduleId: string) => void,
) => () => void

type GeometryClipboardControllerOptions = {
  getTranslator: () => TranslateFn
  /** Показ сообщения пользователю; подменяется в тестах. */
  onMessage?: (text: string) => void
  /** Подписка на модули НЯК; подменяется в тестах. */
  observe?: ObserveFn
}

export class GeometryClipboardController {
  private readonly options: GeometryClipboardControllerOptions
  private readonly candidates = new Set<unknown>()
  private tracked: unknown = null
  private editor: ClipboardEditor | null = null
  private clipboard: GeometryClipboard | null = null
  private observer: MutationObserver | null = null
  private cleanupHook: (() => void) | null = null

  constructor(options: GeometryClipboardControllerOptions) {
    this.options = options
  }

  /** Подписывается на активности редактора и следит за тулбаром. */
  public start(): () => void {
    this.stop()

    this.cleanupHook = installActivityHook(
      {
        onStart: (activity) => {
          this.attachActivity(activity)
        },
        onStop: (activity) => {
          this.detachActivity(activity)
        },
      },
      {
        observe: this.options.observe ?? observeWebpackModules,
      },
    )

    this.observer = new MutationObserver(() => this.syncButtons())
    this.observer.observe(document.documentElement, { childList: true, subtree: true })

    requestGeometryClipboardState()

    return () => this.stop()
  }

  public stop(): void {
    this.detachEditor()
    this.observer?.disconnect()
    this.observer = null
    this.cleanupHook?.()
    this.cleanupHook = null
    removeShiftPanel()
    removeAllClipboardButtons()
  }

  public attachActivity(activity: unknown): boolean {
    this.track(activity)
    this.promote()
    this.syncButtons()
    return this.editor !== null
  }

  public detachActivity(activity: unknown): void {
    if (!this.candidates.delete(activity)) return
    if (activity !== this.tracked) return
    this.detachEditor()
  }

  public detachEditor(): void {
    this.tracked = null
    this.candidates.clear()
    this.editor = null
    removeShiftPanel()
    removeAllClipboardButtons()
  }

  /** Обновляет локальную копию буфера из изолированного мира. */
  public setClipboard(clipboard: unknown): void {
    this.clipboard = normalizeGeometryClipboard(clipboard)
    this.syncButtons()
  }

  public getClipboard(): GeometryClipboard | null {
    return this.clipboard
  }

  /** Копирует геометрию активного объекта в буфер (без id). */
  public copy(): boolean {
    const parts = this.editor?.getParts() ?? []
    if (!this.editor || parts.length === 0) {
      this.show('clipboard.nothingToCopy')
      return false
    }

    const entry: GeometryClipboard = {
      version: GEOMETRY_CLIPBOARD_VERSION,
      copiedAt: Date.now(),
      parts: parts.map((part) => ({
        coordinates: part.coordinates.map((point) => [point[0], point[1]]),
        name: part.name ?? null,
      })),
    }
    this.clipboard = entry
    postGeometryClipboardWrite(entry)
    this.show('clipboard.copied')
    this.syncButtons()
    return true
  }

  public paste(): ClipboardActionResult {
    if (!this.editor) {
      this.show('clipboard.noEditor')
      return 'unavailable'
    }
    if (!this.clipboard || this.clipboard.parts.length === 0) {
      this.show('clipboard.nothingToPaste')
      return 'unavailable'
    }
    if (!this.editor.canPaste()) {
      this.show('clipboard.cannotPaste')
      return 'unavailable'
    }

    const result = this.editor.applyPaste(this.clipboard.parts)
    this.report(result, 'clipboard.pasteDone', 'clipboard.cannotPaste')
    this.syncButtons()
    return result
  }

  public duplicate(): ClipboardActionResult {
    if (!this.editor) {
      this.show('clipboard.noEditor')
      return 'unavailable'
    }
    if (!this.editor.canDuplicate()) {
      this.show('clipboard.cannotDuplicate')
      return 'unavailable'
    }

    const result = this.editor.applyDuplicate()
    this.report(result, 'clipboard.duplicateDone', 'clipboard.cannotDuplicate')
    this.syncButtons()
    return result
  }

  public shift(shift: Partial<MetersShift>): ClipboardActionResult {
    if (!this.editor) {
      this.show('clipboard.noEditor')
      return 'unavailable'
    }
    const dx = Number.isFinite(shift.dx) ? Number(shift.dx) : 0
    const dy = Number.isFinite(shift.dy) ? Number(shift.dy) : 0
    if (dx === 0 && dy === 0) {
      this.show('clipboard.invalidShift')
      return 'unavailable'
    }
    if (!this.editor.canShift()) {
      this.show('clipboard.cannotShift')
      return 'unavailable'
    }

    const result = this.editor.applyShift({ dx, dy })
    this.report(result, 'clipboard.shiftDone', 'clipboard.cannotShift')
    this.syncButtons()
    return result
  }

  private report(
    result: ClipboardActionResult,
    successKey: Parameters<TranslateFn>[0],
    unavailableKey: Parameters<TranslateFn>[0],
  ): void {
    if (result === 'ok') this.show(successKey)
    else if (result === 'unavailable') this.show(unavailableKey)
    else this.show('clipboard.operationFailed')
  }

  private show(key: Parameters<TranslateFn>[0]): void {
    const text = this.options.getTranslator()(key)
    if (this.options.onMessage) {
      this.options.onMessage(text)
    } else {
      showEditorMessage(text)
    }
  }

  private track(activity: unknown): void {
    if (!activity || typeof activity !== 'object') return
    const candidate = activity as { onViewAttrsRequest?: unknown }
    if (typeof candidate.onViewAttrsRequest !== 'function') return
    this.candidates.add(activity)
  }

  private promote(): void {
    let best: { activity: unknown; bridge: ClipboardEditor; score: number } | null = null

    for (const activity of [...this.candidates]) {
      const bridge = createClipboardEditorBridge(activity)
      if (!bridge) {
        this.candidates.delete(activity)
        continue
      }
      const scope = bridge.getScope()
      if (!scope) continue
      const score =
        (scope === 'elements' ? 10 : 0) + (bridge.canCopy() ? 2 : 0) + (bridge.canShift() ? 1 : 0)
      if (!best || score > best.score) best = { activity, bridge, score }
    }

    if (!best) {
      this.tracked = null
      this.editor = null
      return
    }

    this.tracked = best.activity
    this.editor = best.bridge
  }

  private syncButtons(): void {
    this.promote()

    const toolbar = findOnMapToolbar()
    if (!this.editor || !toolbar) {
      removeAllClipboardButtons()
      return
    }

    const t = this.options.getTranslator()
    const editor = this.editor
    const buttons = ensureClipboardButtons([
      {
        id: CLIPBOARD_COPY_BUTTON_ID,
        label: t('clipboard.copyButton'),
        iconSvg: COPY_ICON_SVG,
        onClick: () => this.copy(),
      },
      {
        id: CLIPBOARD_PASTE_BUTTON_ID,
        label: t('clipboard.pasteButton'),
        iconSvg: PASTE_ICON_SVG,
        onClick: () => this.paste(),
      },
      {
        id: CLIPBOARD_DUPLICATE_BUTTON_ID,
        label: t('clipboard.duplicateButton'),
        iconSvg: DUPLICATE_ICON_SVG,
        onClick: () => this.duplicate(),
      },
      {
        id: CLIPBOARD_SHIFT_BUTTON_ID,
        label: t('clipboard.shiftButton'),
        iconSvg: SHIFT_ICON_SVG,
        onClick: (button) => {
          openShiftPanel(button, {
            getTranslator: this.options.getTranslator,
            onApply: (shift) => this.shift(shift) === 'ok',
          })
        },
      },
    ])

    const copyButton = buttons.get(CLIPBOARD_COPY_BUTTON_ID)
    if (copyButton) setClipboardButtonDisabled(copyButton, !editor.canCopy())
    const pasteButton = buttons.get(CLIPBOARD_PASTE_BUTTON_ID)
    if (pasteButton) {
      setClipboardButtonDisabled(
        pasteButton,
        !this.clipboard || this.clipboard.parts.length === 0 || !editor.canPaste(),
      )
    }
    const duplicateButton = buttons.get(CLIPBOARD_DUPLICATE_BUTTON_ID)
    if (duplicateButton) setClipboardButtonDisabled(duplicateButton, !editor.canDuplicate())
    const shiftButton = buttons.get(CLIPBOARD_SHIFT_BUTTON_ID)
    if (shiftButton) setClipboardButtonDisabled(shiftButton, !editor.canShift())
  }
}
