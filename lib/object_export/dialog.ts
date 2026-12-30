import { downloadTextFile } from '@/lib/download'
import type { TranslateFn } from '@/lib/i18n'
import { ensureInjectedStyle, removeInjectedStyle } from '@/lib/injected_styles'
import dialogCss from './dialog.css?inline'
import {
  buildObjectExportFileName,
  exportObjectToText,
  OBJECT_EXPORT_MIME_TYPES,
  type ObjectExportFormat,
} from './format'
import {
  type ExportObjectData,
  loadExportObject,
  type ObjectLoadErrorCode,
  type ObjectLoadResult,
} from './source'

export const OBJECT_EXPORT_DIALOG_ID = 'nmapObjectExportDialog'
export const OBJECT_EXPORT_DIALOG_STYLE_ID = 'nmap-object-export-dialog-style'
/** Стили диалога как строка: нужны тестам снапшота инжектируемых листов. */
export const OBJECT_EXPORT_DIALOG_CSS = dialogCss

const DIALOG_TITLE_ID = 'nmapObjectExportDialogTitle'

const EXPORT_FORMATS: readonly ObjectExportFormat[] = ['geojson', 'kml', 'gpx']
const FORMAT_LABEL_KEYS = {
  geojson: 'objectExport.exportGeoJson',
  kml: 'objectExport.exportKml',
  gpx: 'objectExport.exportGpx',
} as const

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; object: ExportObjectData }
  | { status: 'error'; code: ObjectLoadErrorCode; message?: string }

export type ObjectExportDialogParams = {
  objectId?: string | null
  title?: string | null
}

type ObjectExportDialogOptions = {
  getTranslator: () => TranslateFn
  /** Короткое уведомление о результате действия (тост редактора). */
  notify?: (text: string) => void
  /** Подмена загрузчика объекта в тестах. */
  loadObject?: (params: { objectId: string; title?: string | null }) => Promise<ObjectLoadResult>
}

/**
 * Модальный диалог экспорта выбранного объекта редактора.
 *
 * Живёт в портале на `document.body` с `position: fixed`: нативная карточка
 * объекта обрезает потомков по `overflow`, а диалог должен перекрывать всю
 * страницу. Объект запрашивается у API редактора по id из карточки, без
 * записи Блокнота и Яндекс.Диска.
 */
export class ObjectExportDialog {
  private readonly options: ObjectExportDialogOptions
  private backdrop: HTMLDivElement | null = null
  private dialog: HTMLDivElement | null = null
  private returnFocus: HTMLElement | null = null
  private params: ObjectExportDialogParams = {}
  private state: LoadState = { status: 'idle' }
  private selectedFormat: ObjectExportFormat = 'geojson'
  private requestToken = 0

  constructor(options: ObjectExportDialogOptions) {
    this.options = options
  }

  public isOpen(): boolean {
    return this.backdrop !== null
  }

  public open(params: ObjectExportDialogParams = {}, returnFocus?: HTMLElement | null): void {
    if (typeof document === 'undefined' || !document.body) return

    this.close()
    ensureInjectedStyle(OBJECT_EXPORT_DIALOG_STYLE_ID, dialogCss)

    this.returnFocus = returnFocus ?? null
    this.params = params
    this.selectedFormat = 'geojson'
    this.state = { status: 'loading' }

    const backdrop = document.createElement('div')
    backdrop.id = OBJECT_EXPORT_DIALOG_ID
    backdrop.className = 'nmap-export-dialog-backdrop'
    backdrop.setAttribute('role', 'presentation')
    backdrop.addEventListener('pointerdown', this.handleBackdropPointerDown)

    const dialog = document.createElement('div')
    dialog.className = 'nmap-export-dialog'
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    dialog.setAttribute('aria-labelledby', DIALOG_TITLE_ID)
    dialog.addEventListener('keydown', this.handleDialogKeydown)
    backdrop.appendChild(dialog)
    document.body.appendChild(backdrop)

    this.backdrop = backdrop
    this.dialog = dialog

    document.addEventListener('keydown', this.handleDocumentKeydown, true)
    this.render()
    void this.load()
  }

  public close(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', this.handleDocumentKeydown, true)
    }
    this.requestToken += 1
    this.backdrop?.remove()
    this.backdrop = null
    this.dialog = null
    this.state = { status: 'idle' }
    const returnFocus = this.returnFocus
    this.returnFocus = null
    if (returnFocus?.isConnected) {
      returnFocus.focus()
    }
  }

  public teardown(): void {
    this.close()
    removeInjectedStyle(OBJECT_EXPORT_DIALOG_STYLE_ID)
  }

  private t(key: Parameters<TranslateFn>[0], params?: Record<string, string | number>): string {
    return this.options.getTranslator()(key, params)
  }

  private async load(): Promise<void> {
    const token = ++this.requestToken
    const objectId = this.params.objectId?.trim()
    if (!objectId) {
      this.state = { status: 'error', code: 'NOT_FOUND' }
      this.render()
      return
    }

    this.state = { status: 'loading' }
    this.render()

    try {
      const loadObject = this.options.loadObject ?? loadExportObject
      const result = await loadObject({ objectId, title: this.params.title })
      if (token !== this.requestToken) return

      if (result.ok) {
        this.state = { status: 'ready', object: result.object }
        this.render()
        return
      }
      console.warn('[yamapper] object export load failed:', result.code, result.message ?? '')
      this.state = { status: 'error', code: result.code, message: result.message }
      this.render()
    } catch (error: unknown) {
      if (token !== this.requestToken) return
      console.warn('[yamapper] object export load failed:', error)
      this.state = {
        status: 'error',
        code: 'FAILED',
        message: error instanceof Error ? error.message : String(error),
      }
      this.render()
    }
  }

  private render(): void {
    const dialog = this.dialog
    if (!dialog) return

    dialog.replaceChildren()

    const title = document.createElement('h2')
    title.id = DIALOG_TITLE_ID
    title.className = 'nmap-export-dialog__title'
    title.textContent = this.t('objectExport.title')
    dialog.appendChild(title)

    const state = this.state
    if (state.status === 'idle') return

    if (state.status === 'loading') {
      dialog.appendChild(this.createText(this.t('objectExport.loading')))
      dialog.appendChild(this.createActions([this.createCancelButton()]))
      this.focusInitial()
      return
    }

    if (state.status === 'error') {
      dialog.appendChild(this.createText(this.getErrorText(state.code), true))
      dialog.appendChild(this.createActions([this.createCancelButton(), this.createRetryButton()]))
      this.focusInitial()
      return
    }

    const object = state.object
    const selectedObjectName = object.title ?? this.params.title ?? object.id
    dialog.appendChild(
      this.createText(this.t('objectExport.selectedObject', { name: selectedObjectName })),
    )
    dialog.appendChild(this.createFormatFieldset())

    const exportButton = this.createButton(
      this.t('objectExport.exportAction'),
      'nmap-export-dialog__button nmap-export-dialog__button--primary',
    )
    exportButton.dataset.action = 'export'
    exportButton.addEventListener('click', () => this.handleExport())

    dialog.appendChild(this.createActions([this.createCancelButton(), exportButton]))
    this.focusInitial()
  }

  private createFormatFieldset(): HTMLFieldSetElement {
    const fieldset = document.createElement('fieldset')
    fieldset.className = 'nmap-export-dialog__fieldset'

    const legend = document.createElement('legend')
    legend.className = 'nmap-export-dialog__legend'
    legend.textContent = this.t('objectExport.format')
    fieldset.appendChild(legend)

    const options = document.createElement('div')
    options.className = 'nmap-export-dialog__options'
    for (const format of EXPORT_FORMATS) {
      const label = document.createElement('label')
      label.className = 'nmap-export-dialog__radio'

      const check = document.createElement('span')
      check.className = 'nmap-export-dialog__check'
      const input = document.createElement('input')
      input.type = 'radio'
      input.name = 'nmap-export-format'
      input.value = format
      input.checked = this.selectedFormat === format
      input.dataset.format = format
      input.addEventListener('change', () => {
        if (input.checked) this.selectedFormat = format
      })
      check.appendChild(input)
      label.appendChild(check)

      const caption = document.createElement('span')
      caption.textContent = this.t(FORMAT_LABEL_KEYS[format])
      label.appendChild(caption)
      options.appendChild(label)
    }
    fieldset.appendChild(options)
    return fieldset
  }

  private createRetryButton(): HTMLButtonElement {
    const retry = this.createButton(
      this.t('objectExport.retry'),
      'nmap-export-dialog__button nmap-export-dialog__button--primary',
    )
    retry.dataset.action = 'retry'
    retry.addEventListener('click', () => {
      void this.load()
    })
    return retry
  }

  private getErrorText(code: ObjectLoadErrorCode): string {
    if (code === 'NOT_FOUND') return this.t('objectExport.notFound')
    if (code === 'NO_GEOMETRY') return this.t('objectExport.noGeometry')
    return this.t('objectExport.loadError')
  }

  private createText(text: string, isError = false): HTMLParagraphElement {
    const paragraph = document.createElement('p')
    paragraph.className = isError
      ? 'nmap-export-dialog__text nmap-export-dialog__error'
      : 'nmap-export-dialog__text'
    paragraph.setAttribute('role', isError ? 'alert' : 'status')
    paragraph.textContent = text
    return paragraph
  }

  private createActions(buttons: HTMLButtonElement[]): HTMLDivElement {
    const actions = document.createElement('div')
    actions.className = 'nmap-export-dialog__actions'
    actions.append(...buttons)
    return actions
  }

  private createButton(label: string, className = 'nmap-export-dialog__button'): HTMLButtonElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = className
    button.textContent = label
    return button
  }

  private createCancelButton(): HTMLButtonElement {
    const cancel = this.createButton(this.t('objectExport.cancel'))
    cancel.dataset.action = 'cancel'
    cancel.addEventListener('click', () => this.close())
    return cancel
  }

  private handleExport(): void {
    if (this.state.status !== 'ready') return
    const format = this.selectedFormat
    const object = this.state.object
    const text = exportObjectToText(object, format)
    if (!text) return
    downloadTextFile({
      fileName: buildObjectExportFileName({
        id: object.id,
        title: object.title,
        format,
      }),
      content: text,
      mimeType: OBJECT_EXPORT_MIME_TYPES[format],
    })
    this.options.notify?.(this.t('objectExport.exported'))
    this.close()
  }

  private getFocusableElements(): HTMLElement[] {
    if (!this.dialog) return []
    return Array.from(
      this.dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ),
    )
  }

  private focusInitial(): void {
    const cancel = this.dialog?.querySelector<HTMLButtonElement>('[data-action="cancel"]')
    if (cancel) {
      cancel.focus()
      return
    }
    this.getFocusableElements()[0]?.focus()
  }

  private handleBackdropPointerDown = (event: PointerEvent): void => {
    if (event.target === this.backdrop) {
      this.close()
    }
  }

  private handleDialogKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab') return
    const items = this.getFocusableElements()
    if (items.length === 0) return
    const active = document.activeElement
    const currentIndex = active instanceof HTMLElement ? items.indexOf(active) : -1
    const nextIndex = event.shiftKey
      ? currentIndex <= 0
        ? items.length - 1
        : currentIndex - 1
      : currentIndex < 0 || currentIndex >= items.length - 1
        ? 0
        : currentIndex + 1
    event.preventDefault()
    items[nextIndex]?.focus()
  }

  private handleDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.backdrop) return
    event.preventDefault()
    this.close()
  }
}
