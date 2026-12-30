import type { TranslateFn } from '@/lib/i18n'
import { ensureInjectedStyle, removeInjectedStyle } from '@/lib/injected_styles'
import {
  findObjectMenu,
  readObjectIdFromUrl,
  readObjectTitle,
} from '@/lib/object_tracker/native_menu'
import objectMenuCss from './object_menu.css?inline'

export const NOTEBOOK_EXPORT_MENU_ITEM_CLASS = 'nmap-export-object-menu-item'
export const NOTEBOOK_EXPORT_OBJECT_MENU_STYLE_ID = 'nmap-notebook-export-object-menu-style'
/** Стили пункта меню как строка: нужны тестам снапшота инжектируемых листов. */
export const NOTEBOOK_EXPORT_OBJECT_MENU_CSS = objectMenuCss

const NATIVE_MORE_ICON_SELECTORS = [
  '.nk-geoobject-viewer-view .nk-sidebar-header-view .nk-icon_id_more',
  '.nk-sidebar-header-view .nk-icon_id_more',
] as const

const TRACKER_MENU_ITEM_CLASS = 'nmap-ot-menu-item'
const SYNC_DELAYS_MS = [0, 40, 120, 300, 700] as const
const OBSERVER_SYNC_DELAY_MS = 30
const TRUSTED_MENU_WINDOW_MS = 5000

type ExportMenuContext = {
  objectId: string
  title: string
}

type NotebookExportObjectMenuOptions = {
  onExport: (context: ExportMenuContext) => void
  getTranslator: () => TranslateFn
}

const isMoreIconTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false
  return NATIVE_MORE_ICON_SELECTORS.some((selector) => Boolean(target.closest(selector)))
}

const isMenuMutation = (record: MutationRecord): boolean => {
  const target = record.target
  if (!(target instanceof Element)) return false
  if (record.type === 'attributes') {
    return target.classList.contains('nk-popup') || target.classList.contains('nk-menu')
  }
  return Boolean(
    target.closest('.nk-popup__content') ||
      target.closest('.nk-menu') ||
      target.classList.contains('nk-portal'),
  )
}

/** Кнопка у шапки карточки объекта — к ней привязывается меню экспорта. */
export const findObjectMenuAnchor = (root: ParentNode = document): HTMLElement | null => {
  for (const selector of NATIVE_MORE_ICON_SELECTORS) {
    const icon = root.querySelector<HTMLElement>(selector)
    if (!icon) continue
    const button = icon.closest<HTMLElement>('button, a, [role="button"]')
    return button ?? icon
  }
  return root.querySelector<HTMLElement>('.nk-sidebar-header-view')
}

/**
 * Пункт «Экспортировать объект» в нативном меню карточки.
 *
 * Ставит пункт перед пунктом наблюдения, чтобы тот оставался последним, и
 * сам не переставляет уже вставленный пункт на каждой мутации.
 */
export class NotebookExportObjectMenu {
  private readonly options: NotebookExportObjectMenuOptions
  private started = false
  private context: ExportMenuContext | null = null
  private item: HTMLElement | null = null
  private syncTimers: Array<ReturnType<typeof setTimeout>> = []
  private observer: MutationObserver | null = null
  private observerTimer: ReturnType<typeof setTimeout> | null = null
  private trustedMenuUntil = 0

  constructor(options: NotebookExportObjectMenuOptions) {
    this.options = options
  }

  public start(): void {
    if (this.started || typeof document === 'undefined') return
    this.started = true
    ensureInjectedStyle(NOTEBOOK_EXPORT_OBJECT_MENU_STYLE_ID, objectMenuCss)
    document.addEventListener('click', this.handleDocumentClick, true)
    document.addEventListener('keydown', this.handleDocumentKeydown, true)
    this.startObserver()
    this.sync()
  }

  public stop(): void {
    if (!this.started) return
    this.started = false
    document.removeEventListener('click', this.handleDocumentClick, true)
    document.removeEventListener('keydown', this.handleDocumentKeydown, true)
    this.stopObserver()
    this.cancelScheduledSync()
    this.context = null
    this.removeMenuItem()
    removeInjectedStyle(NOTEBOOK_EXPORT_OBJECT_MENU_STYLE_ID)
  }

  public sync(): void {
    if (!this.started) return
    const menu = findObjectMenu(document, Date.now() < this.trustedMenuUntil)
    if (!menu) return

    const context = this.readPageContext() ?? this.context
    if (!context) return

    this.context = context
    const item = this.ensureMenuItem(menu)
    this.applyItemState(item, context)
  }

  private handleDocumentClick = (event: MouseEvent): void => {
    if (!isMoreIconTarget(event.target)) return
    this.rememberMenuContext()
  }

  private handleDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    if (!isMoreIconTarget(event.target)) return
    this.rememberMenuContext()
  }

  private rememberMenuContext(): void {
    const context = this.readPageContext()
    if (!context) {
      this.context = null
      return
    }
    this.context = context
    this.trustedMenuUntil = Date.now() + TRUSTED_MENU_WINDOW_MS
    this.cancelScheduledSync()
    for (const delay of SYNC_DELAYS_MS) {
      this.syncTimers.push(setTimeout(() => this.sync(), delay))
    }
  }

  private readPageContext(): ExportMenuContext | null {
    if (typeof window === 'undefined') return null
    const objectId = readObjectIdFromUrl(window.location.href)
    if (!objectId) return null
    return { objectId, title: readObjectTitle() }
  }

  private startObserver(): void {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return
    this.observer = new MutationObserver((records) => {
      if (!records.some(isMenuMutation)) return
      this.scheduleObserverSync()
    })
    this.observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    })
  }

  private stopObserver(): void {
    this.observer?.disconnect()
    this.observer = null
    if (this.observerTimer !== null) {
      clearTimeout(this.observerTimer)
      this.observerTimer = null
    }
  }

  private scheduleObserverSync(): void {
    if (this.observerTimer !== null) return
    this.observerTimer = setTimeout(() => {
      this.observerTimer = null
      this.sync()
    }, OBSERVER_SYNC_DELAY_MS)
  }

  private cancelScheduledSync(): void {
    for (const timer of this.syncTimers) clearTimeout(timer)
    this.syncTimers = []
  }

  private ensureMenuItem(menu: HTMLElement): HTMLElement {
    const group = menu.querySelector<HTMLElement>('.nk-menu__group') ?? menu
    const existing = group.querySelector<HTMLElement>(`.${NOTEBOOK_EXPORT_MENU_ITEM_CLASS}`)
    const item = existing ?? this.createMenuItem()

    const trackerItem = group.querySelector<HTMLElement>(`.${TRACKER_MENU_ITEM_CLASS}`)
    if (trackerItem) {
      if (item.parentElement !== group || item.nextElementSibling !== trackerItem) {
        group.insertBefore(item, trackerItem)
      }
    } else if (item.parentElement !== group) {
      group.appendChild(item)
    }

    this.item = item
    return item
  }

  private createMenuItem(): HTMLElement {
    const item = document.createElement('div')
    item.className = `nk-menu-item nk-menu-item_theme_islands nk-menu-item_size_m ${NOTEBOOK_EXPORT_MENU_ITEM_CLASS}`
    item.setAttribute('role', 'menuitem')
    item.tabIndex = 0

    item.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.activate()
    })
    item.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      this.activate()
    })
    return item
  }

  private applyItemState(item: HTMLElement, context: ExportMenuContext): void {
    const label = this.options.getTranslator()('notebookExport.menuExportObject')
    if (item.textContent !== label) {
      item.textContent = label
    }
    item.dataset.nmapObjectId = context.objectId
    item.dataset.nmapObjectTitle = context.title
    item.setAttribute('aria-disabled', 'false')
    item.classList.remove('nmap-ot-menu-item_disabled')
    item.tabIndex = 0
  }

  private activate(): void {
    const item = this.item
    if (!item) return
    const objectId = item.dataset.nmapObjectId ?? ''
    const title = item.dataset.nmapObjectTitle ?? ''
    this.closeMenu()
    this.options.onExport({ objectId, title })
  }

  private closeMenu(): void {
    if (typeof document === 'undefined') return
    document.body.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }),
    )
    document.body.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, view: window }),
    )
  }

  private removeMenuItem(): void {
    if (typeof document === 'undefined') return
    document.querySelectorAll(`.${NOTEBOOK_EXPORT_MENU_ITEM_CLASS}`).forEach((element) => {
      element.remove()
    })
    this.item = null
  }
}
