import { browser } from 'wxt/browser'
import { readNativeLocale, type TranslateFn } from '@/lib/i18n'
import { ensureInjectedStyle, removeInjectedStyle } from '@/lib/injected_styles'
import type { NmapIndex } from '@/lib/nmap_index'
import { copyTextToClipboard } from './clipboard'
import {
  buildExportFileName,
  buildNotebookCoordinateText,
  exportNotebookToText,
  NOTEBOOK_EXPORT_MIME_TYPES,
  type NotebookExportFormat,
  selectNotebookObjects,
} from './core'
import { downloadTextFile } from './download'
import dialogCss from './export_dialog.css?inline'
import {
  destroyNotebookExportPermissionOverlay,
  syncNotebookExportPermissionOverlay,
} from './permission_overlay'
import { NOTEBOOK_EXPORT_ACTION, type NotebookIndexResponse } from './protocol'

export const NOTEBOOK_EXPORT_DIALOG_ID = 'nmapNotebookExportDialog'
export const NOTEBOOK_EXPORT_DIALOG_STYLE_ID = 'nmap-notebook-export-dialog-style'
/** Стили диалога как строка: нужны тестам снапшота инжектируемых листов. */
export const NOTEBOOK_EXPORT_DIALOG_CSS = dialogCss

const DIALOG_TITLE_ID = 'nmapNotebookExportDialogTitle'

const EXPORT_FORMATS: readonly NotebookExportFormat[] = ['geojson', 'kml', 'gpx']
const FORMAT_LABEL_KEYS = {
  geojson: 'notebookExport.exportGeoJson',
  kml: 'notebookExport.exportKml',
  gpx: 'notebookExport.exportGpx',
} as const

type LoadErrorCode =
  | 'AUTH_REQUIRED'
  | 'PERMISSION_REQUIRED'
  | 'INVALID_DATE'
  | 'NOT_FOUND'
  | 'FAILED'

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; index: NmapIndex }
  | { status: 'error'; code: LoadErrorCode; message?: string }

export type NotebookExportDialogParams = {
  date?: string | null
  objectId?: string | null
  title?: string | null
}

type NotebookExportDialogOptions = {
  getTranslator: () => TranslateFn
  /** Короткое уведомление о результате действия (тост редактора). */
  notify?: (text: string) => void
}

const isNotebookIndex = (value: unknown): value is NmapIndex => {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.paths === 'object' &&
    candidate.paths !== null &&
    typeof candidate.points === 'object' &&
    candidate.points !== null
  )
}

/**
 * Модальный диалог экспорта выбранного объекта Блокнота.
 *
 * Живёт в портале на `document.body` с `position: fixed`: нативная карточка
 * объекта обрезает потомков по `overflow`, а диалог должен перекрывать всю
 * страницу. Запись читается с Диска только на чтение через background.
 */
export class NotebookExportDialog {
  private readonly options: NotebookExportDialogOptions
  private backdrop: HTMLDivElement | null = null
  private dialog: HTMLDivElement | null = null
  private returnFocus: HTMLElement | null = null
  private params: NotebookExportDialogParams = {}
  private state: LoadState = { status: 'idle' }
  private selectedFormat: NotebookExportFormat = 'geojson'
  private isLoggingIn = false
  private autoLoginAttempted = false
  private requestToken = 0

  constructor(options: NotebookExportDialogOptions) {
    this.options = options
  }

  public isOpen(): boolean {
    return this.backdrop !== null
  }

  public open(params: NotebookExportDialogParams = {}, returnFocus?: HTMLElement | null): void {
    if (typeof document === 'undefined' || !document.body) return

    this.close()
    ensureInjectedStyle(NOTEBOOK_EXPORT_DIALOG_STYLE_ID, dialogCss)

    this.returnFocus = returnFocus ?? null
    this.params = params
    this.autoLoginAttempted = false
    this.isLoggingIn = false
    this.selectedFormat = 'geojson'
    this.state = { status: 'loading' }

    const backdrop = document.createElement('div')
    backdrop.id = NOTEBOOK_EXPORT_DIALOG_ID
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
    syncNotebookExportPermissionOverlay(null)
    this.backdrop?.remove()
    this.backdrop = null
    this.dialog = null
    this.state = { status: 'idle' }
    this.isLoggingIn = false
    this.autoLoginAttempted = false
    const returnFocus = this.returnFocus
    this.returnFocus = null
    if (returnFocus?.isConnected) {
      returnFocus.focus()
    }
  }

  public teardown(): void {
    this.close()
    destroyNotebookExportPermissionOverlay()
    removeInjectedStyle(NOTEBOOK_EXPORT_DIALOG_STYLE_ID)
  }

  private t(key: Parameters<TranslateFn>[0], params?: Record<string, string | number>): string {
    return this.options.getTranslator()(key, params)
  }

  private async load(): Promise<void> {
    const token = ++this.requestToken
    const date = this.params.date?.trim()
    if (!date) {
      this.state = { status: 'error', code: 'NOT_FOUND' }
      this.render()
      return
    }

    this.isLoggingIn = false
    this.state = { status: 'loading' }
    this.render()

    try {
      const response = (await browser.runtime.sendMessage({
        action: NOTEBOOK_EXPORT_ACTION,
        targetDate: date,
        locale: readNativeLocale(),
      })) as NotebookIndexResponse | undefined
      if (token !== this.requestToken) return

      if (response?.ok && isNotebookIndex(response.data)) {
        this.state = { status: 'ready', index: response.data }
        this.render()
        return
      }
      if (response && !response.ok) {
        if (response.code === 'AUTH_REQUIRED' && !this.autoLoginAttempted) {
          this.autoLoginAttempted = true
          await this.login()
          return
        }
        this.state = {
          status: 'error',
          code: response.code,
          message: response.message,
        }
        this.render()
        return
      }
      this.state = { status: 'error', code: 'FAILED' }
      this.render()
    } catch (error: unknown) {
      if (token !== this.requestToken) return
      this.state = {
        status: 'error',
        code: 'FAILED',
        message: error instanceof Error ? error.message : String(error),
      }
      this.render()
    }
  }

  private async login(): Promise<void> {
    const token = ++this.requestToken
    this.isLoggingIn = true
    this.state = { status: 'loading' }
    this.render()

    try {
      const response = (await browser.runtime.sendMessage({
        action: 'login',
        locale: readNativeLocale(),
      })) as { ok?: boolean } | undefined
      if (token !== this.requestToken) return
      this.isLoggingIn = false
      if (response?.ok) {
        await this.load()
        return
      }
      this.state = { status: 'error', code: 'AUTH_REQUIRED' }
      this.render()
    } catch {
      if (token !== this.requestToken) return
      this.isLoggingIn = false
      this.state = { status: 'error', code: 'AUTH_REQUIRED' }
      this.render()
    }
  }

  private render(): void {
    const dialog = this.dialog
    if (!dialog) return

    syncNotebookExportPermissionOverlay(null)
    dialog.replaceChildren()

    const title = document.createElement('h2')
    title.id = DIALOG_TITLE_ID
    title.className = 'nmap-export-dialog__title'
    title.textContent = this.t('notebookExport.title')
    dialog.appendChild(title)

    const state = this.state
    if (state.status === 'idle') return

    if (state.status === 'loading') {
      dialog.appendChild(
        this.createText(
          this.isLoggingIn ? this.t('notebookExport.loggingIn') : this.t('notebookExport.loading'),
        ),
      )
      dialog.appendChild(this.createActions([this.createCancelButton()]))
      this.focusInitial()
      return
    }

    if (state.status === 'error') {
      const error = this.createText(this.getErrorText(state.code), true)
      dialog.appendChild(error)
      dialog.appendChild(this.createActions(this.createErrorActions(state.code)))
      this.focusInitial()
      return
    }

    const objects = selectNotebookObjects(state.index, {
      objectId: this.params.objectId,
      title: this.params.title,
    })
    if (this.params.objectId && objects.length === 0) {
      dialog.appendChild(this.createText(this.t('notebookExport.objectNotFound'), true))
      dialog.appendChild(this.createActions([this.createCancelButton()]))
      this.focusInitial()
      return
    }
    if (objects.length === 0) {
      dialog.appendChild(this.createText(this.t('notebookExport.notFound')))
      dialog.appendChild(this.createActions([this.createCancelButton()]))
      this.focusInitial()
      return
    }

    const selectedObjectName = this.params.title ?? objects[0]?.name ?? this.params.objectId ?? ''
    if (this.params.objectId || selectedObjectName) {
      dialog.appendChild(
        this.createText(this.t('notebookExport.selectedObject', { name: selectedObjectName })),
      )
    }

    dialog.appendChild(this.createFormatFieldset())

    const copyButton = this.createButton(this.t('notebookExport.copyCoordinates'))
    copyButton.dataset.action = 'copy'
    copyButton.addEventListener('click', () => void this.handleCopy())

    const exportButton = this.createButton(
      this.t('notebookExport.exportAction'),
      'nmap-export-dialog__button nmap-export-dialog__button--primary',
    )
    exportButton.dataset.action = 'export'
    exportButton.addEventListener('click', () => this.handleExport())

    dialog.appendChild(this.createActions([copyButton, this.createCancelButton(), exportButton]))
    this.focusInitial()
  }

  private createFormatFieldset(): HTMLFieldSetElement {
    const fieldset = document.createElement('fieldset')
    fieldset.className = 'nmap-export-dialog__fieldset'

    const legend = document.createElement('legend')
    legend.className = 'nmap-export-dialog__legend'
    legend.textContent = this.t('notebookExport.format')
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

  private createErrorActions(code: LoadErrorCode): HTMLButtonElement[] {
    const cancel = this.createCancelButton()

    if (code === 'PERMISSION_REQUIRED') {
      const grant = this.createButton(
        this.t('notebookExport.grantPermission'),
        'nmap-export-dialog__button nmap-export-dialog__button--primary',
      )
      grant.dataset.action = 'grant'
      syncNotebookExportPermissionOverlay(grant, {
        getLabel: () => this.t('notebookExport.grantPermission'),
        onResolved: () => {
          void this.load()
        },
      })
      return [cancel, grant]
    }
    if (code === 'AUTH_REQUIRED') {
      const login = this.createButton(
        this.t('notebookExport.login'),
        'nmap-export-dialog__button nmap-export-dialog__button--primary',
      )
      login.dataset.action = 'login'
      login.addEventListener('click', () => {
        this.autoLoginAttempted = true
        void this.login()
      })
      return [cancel, login]
    }

    const retry = this.createButton(
      this.t('notebookExport.retry'),
      'nmap-export-dialog__button nmap-export-dialog__button--primary',
    )
    retry.dataset.action = 'retry'
    retry.addEventListener('click', () => {
      void this.load()
    })
    return [cancel, retry]
  }

  private getErrorText(code: LoadErrorCode): string {
    switch (code) {
      case 'AUTH_REQUIRED':
        return this.t('notebookExport.authRequired')
      case 'PERMISSION_REQUIRED':
        return this.t('notebookExport.permissionRequired')
      case 'NOT_FOUND':
        return this.t('notebookExport.notFound')
      case 'INVALID_DATE':
        return this.t('common.invalidDateFormat')
      default:
        return this.t('notebookExport.loadError')
    }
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
    const cancel = this.createButton(this.t('notebookExport.cancel'))
    cancel.dataset.action = 'cancel'
    cancel.addEventListener('click', () => this.close())
    return cancel
  }

  private handleExport(): void {
    if (this.state.status !== 'ready') return
    const format = this.selectedFormat
    const index = this.state.index
    const { objectId, title, date } = this.params
    const text = exportNotebookToText(index, {
      format,
      objectId,
      title,
      collectionName: date ?? undefined,
    })
    if (!text) return

    const objects = selectNotebookObjects(index, { objectId, title })
    const selectedObjectName = title ?? objects[0]?.name ?? objectId ?? ''
    downloadTextFile({
      fileName: buildExportFileName({
        date,
        format,
        objectName: objectId ? selectedObjectName : null,
      }),
      content: text,
      mimeType: NOTEBOOK_EXPORT_MIME_TYPES[format],
    })
    this.options.notify?.(this.t('notebookExport.exported'))
    this.close()
  }

  private async handleCopy(): Promise<void> {
    if (this.state.status !== 'ready') return
    const token = this.requestToken
    const text = buildNotebookCoordinateText(this.state.index, {
      objectId: this.params.objectId,
      title: this.params.title,
    })
    if (!text) return

    const copied = await copyTextToClipboard(text)
    if (token !== this.requestToken) return
    this.options.notify?.(
      this.t(copied ? 'notebookExport.copySuccess' : 'notebookExport.copyError'),
    )
    if (copied) {
      this.close()
    }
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
