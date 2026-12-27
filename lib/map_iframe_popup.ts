import { browser } from 'wxt/browser'
import { markNmapOwned } from '@/lib/go_to/ownership'
import { applyGoToTheme } from '@/lib/go_to_theme'
import { withNativeLocaleParam } from '@/lib/locale_bridge'
import { readNativeLocale } from '@/lib/native_locale'
import { readNativeTheme } from '@/lib/native_theme'
import { withNativeThemeParam } from '@/lib/theme_bridge'

const VIEWPORT_MARGIN = 12
const BUTTON_GAP = 10
const MIN_USABLE_HEIGHT = 160
const DEFAULT_POPUP_HEIGHT = 580
const DEFAULT_POPUP_WIDTH = 500

type MapIframePopupOptions = {
  popupId: string
  pagePath: string
  popupClassName: string
  contentClassName: string
  iframeClassName: string
  /** Сообщение из iframe с желаемой высотой содержимого. */
  fitHeightMessage?: string
}

export type MapIframePopupQueryParams = Record<string, string | undefined>

type MapIframePopup = {
  isOpen: () => boolean
  close: () => void
  toggle: (button: HTMLElement, queryParams?: MapIframePopupQueryParams) => void
  teardown: () => void
}

const withQueryParams = (url: string, queryParams?: MapIframePopupQueryParams): string => {
  if (!queryParams) return url
  const entries = Object.entries(queryParams).filter(
    (entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== '',
  )
  if (entries.length === 0) return url

  const hashIndex = url.indexOf('#')
  const base = hashIndex === -1 ? url : url.slice(0, hashIndex)
  const hash = hashIndex === -1 ? '' : url.slice(hashIndex)
  const separator = base.includes('?') ? '&' : '?'
  const query = entries
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
  return `${base}${separator}${query}${hash}`
}

const isExtensionContextInvalidated = (error: unknown): boolean =>
  error instanceof Error && error.message.includes('Extension context invalidated')

const getExtensionPageUrl = (pagePath: string): string | null => {
  try {
    const getRuntimeUrl = browser.runtime.getURL as (path: string) => string
    return getRuntimeUrl(pagePath)
  } catch (error) {
    if (isExtensionContextInvalidated(error)) {
      return null
    }
    throw error
  }
}

/** Popup расширения с iframe, привязанный к кнопке панели карты. */
export const createMapIframePopup = (options: MapIframePopupOptions): MapIframePopup => {
  let popup: HTMLDivElement | null = null
  let activeButton: HTMLElement | null = null
  let activeFrame: HTMLIFrameElement | null = null
  let contentHeight: number | null = null

  const positionPopup = (): void => {
    if (!popup || !activeButton) return

    const buttonRect = activeButton.getBoundingClientRect()
    if (buttonRect.width === 0 && buttonRect.height === 0) return

    const spaceAbove = Math.max(buttonRect.top - BUTTON_GAP - VIEWPORT_MARGIN, 0)
    const spaceBelow = Math.max(
      document.documentElement.clientHeight - buttonRect.bottom - BUTTON_GAP - VIEWPORT_MARGIN,
      0,
    )
    const openBelow = spaceBelow >= spaceAbove || spaceAbove < MIN_USABLE_HEIGHT
    const availableHeight = openBelow ? spaceBelow : spaceAbove
    const measuredWidth = popup.getBoundingClientRect().width
    const popupWidth =
      measuredWidth || Math.min(DEFAULT_POPUP_WIDTH, document.documentElement.clientWidth - 24)
    const maxLeft = Math.max(document.documentElement.clientWidth - popupWidth - VIEWPORT_MARGIN, 0)

    const baseHeight = Math.min(DEFAULT_POPUP_HEIGHT, availableHeight)
    const height = Math.min(Math.max(baseHeight, contentHeight ?? 0), availableHeight)

    popup.style.left = `${Math.max(Math.min(buttonRect.left, maxLeft), VIEWPORT_MARGIN)}px`
    popup.style.maxHeight = `${availableHeight}px`
    popup.style.height = `${Math.max(height, 0)}px`

    if (openBelow) {
      popup.style.top = `${buttonRect.bottom + BUTTON_GAP}px`
      popup.style.bottom = 'auto'
    } else {
      popup.style.bottom = `${document.documentElement.clientHeight - buttonRect.top + BUTTON_GAP}px`
      popup.style.top = 'auto'
    }
  }

  const close = (): void => {
    document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
    document.removeEventListener('keydown', handleDocumentKeyDown)
    window.removeEventListener('resize', positionPopup)
    window.removeEventListener('message', handleFrameMessage)
    popup?.remove()
    activeButton?.setAttribute('aria-expanded', 'false')
    popup = null
    activeButton = null
    activeFrame = null
    contentHeight = null
  }

  const handleFrameMessage = (event: MessageEvent): void => {
    if (!activeFrame || !options.fitHeightMessage) {
      return
    }

    // `event.source` намеренно не сверяем с `contentWindow`: в изолированном
    // мире content script Firefox объекты окна не равны по идентичности.
    // Достаточно уникального действия сообщения.
    const data = event.data as { action?: string; height?: number } | null | undefined
    if (data?.action !== options.fitHeightMessage) {
      return
    }

    contentHeight =
      typeof data.height === 'number' && Number.isFinite(data.height) && data.height > 0
        ? data.height
        : null
    positionPopup()
  }

  const handleDocumentPointerDown = (event: PointerEvent): void => {
    const target = event.target
    if (!(target instanceof Node)) return
    if (popup?.contains(target) || activeButton?.contains(target)) return
    close()
  }

  const handleDocumentKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      close()
    }
  }

  const createPopupElement = (
    button: HTMLElement,
    queryParams?: MapIframePopupQueryParams,
  ): HTMLDivElement | null => {
    const pageUrl = getExtensionPageUrl(options.pagePath)
    if (!pageUrl) {
      return null
    }

    const element = document.createElement('div')
    element.id = options.popupId
    element.className = options.popupClassName
    markNmapOwned(element)

    const content = document.createElement('div')
    content.className = options.contentClassName

    const iframe = document.createElement('iframe')
    iframe.className = options.iframeClassName
    iframe.src = withQueryParams(
      withNativeLocaleParam(withNativeThemeParam(pageUrl, readNativeTheme()), readNativeLocale()),
      queryParams,
    )
    iframe.title = button.getAttribute('aria-label') ?? ''

    content.appendChild(iframe)
    element.appendChild(content)
    return element
  }

  const isOpen = (): boolean => popup?.isConnected === true

  const toggle = (button: HTMLElement, queryParams?: MapIframePopupQueryParams): void => {
    if (isOpen()) {
      close()
      return
    }

    const createdPopup = createPopupElement(button, queryParams)
    if (!createdPopup) {
      return
    }

    activeButton = button
    popup = createdPopup
    activeFrame = createdPopup.querySelector<HTMLIFrameElement>('iframe')
    button.setAttribute('aria-expanded', 'true')
    document.documentElement.appendChild(popup)
    applyGoToTheme(createdPopup)
    positionPopup()
    // Открытие идёт из click (после pointerup), поэтому pointerdown текущего жеста уже прошёл.
    document.addEventListener('pointerdown', handleDocumentPointerDown, true)
    document.addEventListener('keydown', handleDocumentKeyDown)
    window.addEventListener('resize', positionPopup)
    window.addEventListener('message', handleFrameMessage)
  }

  return {
    isOpen,
    close,
    toggle,
    teardown: close,
  }
}
