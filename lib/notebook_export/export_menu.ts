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
import menuCss from './export_menu.css?inline'
import {
  destroyNotebookExportPermissionOverlay,
  syncNotebookExportPermissionOverlay,
} from './permission_overlay'
import { NOTEBOOK_EXPORT_ACTION, type NotebookIndexResponse } from './protocol'

export const NOTEBOOK_EXPORT_MENU_ID = 'nmapNotebookExportMenu'
export const NOTEBOOK_EXPORT_MENU_STYLE_ID = 'nmap-notebook-export-menu-style'
/** Стили меню как строка: нужны тестам снапшота инжектируемых листов. */
export const NOTEBOOK_EXPORT_MENU_CSS = menuCss

const EXPORT_FORMATS: readonly NotebookExportFormat[] = ['geojson', 'kml', 'gpx']
const FORMAT_LABEL_KEYS = {
  geojson: 'notebookExport.exportGeoJson',
  kml: 'notebookExport.exportKml',
  gpx: 'notebookExport.exportGpx',
} as const

const POPUP_GAP = 6
const VIEWPORT_MARGIN = 8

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

export type NotebookExportMenuParams = {
  date?: string | null
  objectId?: string | null
  title?: string | null
}

type NotebookExportMenuOptions = {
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
 * Компактное меню экспорта выбранного объекта Блокнота.
 *
 * Живёт в портале на `document.body` с `position: fixed`: нативная карточка
 * объекта обрезает потомков по `overflow`, а меню должно выходить за её
 * пределы. Запись читается с Диска только на чтение через background.
 */
export class NotebookExportMenu {
  private readonly options: NotebookExportMenuOptions
  private element: HTMLDivElement | null = null
  private anchor: HTMLElement | null = null
  private params: NotebookExportMenuParams = {}
  private state: LoadState = { status: 'idle' }
  private isLoggingIn = false
  private autoLoginAttempted = false
  private requestToken = 0

  constructor(options: NotebookExportMenuOptions) {
    this.options = options
  }

  public isOpen(): boolean {
    return this.element !== null
  }

  public toggle(anchor: HTMLElement, params: NotebookExportMenuParams = {}): void {
    if (this.element && this.anchor === anchor) {
      this.close()
      return
    }
    this.open(anchor, params)
  }

  public open(anchor: HTMLElement, params: NotebookExportMenuParams = {}): void {
    if (typeof document === 'undefined' || !document.body) return

    this.close()
    ensureInjectedStyle(NOTEBOOK_EXPORT_MENU_STYLE_ID, menuCss)

    this.anchor = anchor
    this.params = params
    this.autoLoginAttempted = false
    this.isLoggingIn = false
    this.state = { status: 'loading' }

    const element = document.createElement('div')
    element.id = NOTEBOOK_EXPORT_MENU_ID
    element.className = 'nmap-export-menu'
    element.setAttribute('role', 'menu')
    element.setAttribute('aria-label', this.t('notebookExport.menuLabel'))
    element.addEventListener('keydown', this.handleMenuKeydown)
    document.body.appendChild(element)
    this.element = element

    document.addEventListener('pointerdown', this.handleDocumentPointerDown, true)
    document.addEventListener('keydown', this.handleDocumentKeydown, true)
    window.addEventListener('resize', this.handleViewportChange)
    window.addEventListener('scroll', this.handleViewportChange, true)

    this.render()
    this.position()
    void this.load()
  }

  public close(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', this.handleDocumentPointerDown, true)
      document.removeEventListener('keydown', this.handleDocumentKeydown, true)
      window.removeEventListener('resize', this.handleViewportChange)
      window.removeEventListener('scroll', this.handleViewportChange, true)
    }
    this.requestToken += 1
    syncNotebookExportPermissionOverlay(null)
    this.element?.remove()
    this.element = null
    this.anchor = null
    this.params = {}
    this.state = { status: 'idle' }
    this.isLoggingIn = false
    this.autoLoginAttempted = false
  }

  public teardown(): void {
    this.close()
    destroyNotebookExportPermissionOverlay()
    removeInjectedStyle(NOTEBOOK_EXPORT_MENU_STYLE_ID)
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
    const element = this.element
    if (!element) return

    syncNotebookExportPermissionOverlay(null)
    element.replaceChildren()

    const state = this.state
    if (state.status === 'idle') return

    if (state.status === 'loading') {
      element.appendChild(
        this.createStatus(
          this.isLoggingIn ? this.t('notebookExport.loggingIn') : this.t('notebookExport.loading'),
        ),
      )
      return
    }

    if (state.status === 'error') {
      element.appendChild(this.createStatus(this.getErrorText(state.code), true))
      this.appendErrorAction(element, state.code)
      this.focusFirstItem()
      return
    }

    const objects = selectNotebookObjects(state.index, {
      objectId: this.params.objectId,
      title: this.params.title,
    })
    if (this.params.objectId && objects.length === 0) {
      element.appendChild(this.createStatus(this.t('notebookExport.objectNotFound'), true))
      return
    }
    if (objects.length === 0) {
      element.appendChild(this.createStatus(this.t('notebookExport.notFound')))
      return
    }

    for (const format of EXPORT_FORMATS) {
      const item = this.createItem(this.t(FORMAT_LABEL_KEYS[format]))
      item.dataset.format = format
      item.addEventListener('click', () => this.handleExport(format))
      element.appendChild(item)
    }
    const separator = document.createElement('div')
    separator.className = 'nmap-export-menu__separator'
    separator.setAttribute('role', 'separator')
    element.appendChild(separator)

    const copyItem = this.createItem(this.t('notebookExport.copyCoordinates'))
    copyItem.dataset.action = 'copy'
    copyItem.addEventListener('click', () => void this.handleCopy())
    element.appendChild(copyItem)

    this.focusFirstItem()
  }

  private appendErrorAction(element: HTMLDivElement, code: LoadErrorCode): void {
    if (code === 'PERMISSION_REQUIRED') {
      const item = this.createItem(this.t('notebookExport.grantPermission'))
      item.dataset.action = 'grant'
      element.appendChild(item)
      syncNotebookExportPermissionOverlay(item, {
        getLabel: () => this.t('notebookExport.grantPermission'),
        onResolved: () => {
          void this.load()
        },
      })
      return
    }
    if (code === 'AUTH_REQUIRED') {
      const item = this.createItem(this.t('notebookExport.login'))
      item.dataset.action = 'login'
      item.addEventListener('click', () => {
        this.autoLoginAttempted = true
        void this.login()
      })
      element.appendChild(item)
      return
    }
    if (code === 'FAILED' || code === 'NOT_FOUND') {
      const item = this.createItem(this.t('notebookExport.retry'))
      item.dataset.action = 'retry'
      item.addEventListener('click', () => {
        void this.load()
      })
      element.appendChild(item)
    }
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

  private createStatus(text: string, isError = false): HTMLDivElement {
    const status = document.createElement('div')
    status.className = isError
      ? 'nmap-export-menu__status nmap-export-menu__status--error'
      : 'nmap-export-menu__status'
    status.setAttribute('role', isError ? 'alert' : 'status')
    status.textContent = text
    return status
  }

  private createItem(label: string): HTMLButtonElement {
    const item = document.createElement('button')
    item.type = 'button'
    item.className = 'nmap-export-menu__item'
    item.setAttribute('role', 'menuitem')
    item.textContent = label
    return item
  }

  private handleExport(format: NotebookExportFormat): void {
    if (this.state.status !== 'ready') return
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

  private position(): void {
    const element = this.element
    const anchor = this.anchor
    if (!element || !anchor) return

    const rect = anchor.getBoundingClientRect()
    const menuRect = element.getBoundingClientRect()
    const width = menuRect.width || 220
    const height = menuRect.height || 232
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, window.innerWidth - width - VIEWPORT_MARGIN),
    )
    const spaceBelow = window.innerHeight - rect.bottom - POPUP_GAP
    const spaceAbove = rect.top - POPUP_GAP
    const side = spaceBelow >= height || spaceBelow >= spaceAbove ? 'bottom' : 'top'

    element.style.left = `${left}px`
    if (side === 'bottom') {
      element.style.top = `${rect.bottom + POPUP_GAP}px`
      element.style.bottom = ''
    } else {
      element.style.top = ''
      element.style.bottom = `${window.innerHeight - rect.top + POPUP_GAP}px`
    }
  }

  private getMenuItems(): HTMLButtonElement[] {
    if (!this.element) return []
    return Array.from(
      this.element.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'),
    )
  }

  private focusFirstItem(): void {
    this.getMenuItems()[0]?.focus()
  }

  private handleMenuKeydown = (event: KeyboardEvent): void => {
    const items = this.getMenuItems()
    if (items.length === 0) return
    const active = document.activeElement
    const currentIndex = active instanceof HTMLButtonElement ? items.indexOf(active) : -1

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault()
        items[currentIndex < 0 ? 0 : (currentIndex + 1) % items.length]?.focus()
        break
      }
      case 'ArrowUp': {
        event.preventDefault()
        items[currentIndex <= 0 ? items.length - 1 : currentIndex - 1]?.focus()
        break
      }
      case 'Home':
        event.preventDefault()
        items[0]?.focus()
        break
      case 'End':
        event.preventDefault()
        items[items.length - 1]?.focus()
        break
      case 'Tab':
        this.close()
        break
      default:
        break
    }
  }

  private handleDocumentPointerDown = (event: PointerEvent): void => {
    const target = event.target
    if (!(target instanceof Node)) return
    if (this.element?.contains(target)) return
    if (this.anchor?.contains(target)) return
    this.close()
  }

  private handleDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.element) return
    event.preventDefault()
    const anchor = this.anchor
    this.close()
    if (anchor?.isConnected) anchor.focus()
  }

  private handleViewportChange = (): void => {
    this.position()
  }
}
