/**
 * UI-компоненты для страницы nspd.gov.ru: всплывающие уведомления (тосты),
 * кнопки сохранения и плавающий виджет над картой.
 */

import { CADASTRAL_NUMBER_REGEX } from '@/lib/nspd/extractor'

export const NSPD_ACTION_BUTTON_CLASS = 'nmap-nspd-upload-btn'
export const NSPD_KEEP_TAB_OPEN_CLASS = 'nmap-nspd-keep-tab-open'
export const NSPD_KEEP_TAB_OPEN_INPUT_ID = 'nmapNspdKeepTabOpen'
export const NSPD_TOAST_CONTAINER_ID = 'nmapNspdToastContainer'
export const NSPD_FLOATING_WIDGET_ID = 'nmapNspdFloatingWidget'
export const NSPD_FLOATING_LABEL_ID = 'nmapNspdFloatingWidgetLabel'

export type FloatingWidgetOptions = {
  /** Галочка «Не закрывать вкладку»: оставить вкладку НСПД открытой после выгрузки. */
  keepTabOpen?: boolean
  onKeepTabOpenChange?: (keepTabOpen: boolean) => void
}

type NspdToastType = 'success' | 'error' | 'info'

const TOAST_BG_COLORS: Record<NspdToastType, string> = {
  success: '#2e7d32',
  error: '#d32f2f',
  info: '#333333',
}

/** Показывает временное уведомление на странице НСПД. */
export const showNspdToast = (
  message: string,
  type: NspdToastType = 'info',
  durationMs = 4000,
): void => {
  if (typeof document === 'undefined') return

  let container = document.getElementById(NSPD_TOAST_CONTAINER_ID)
  if (!container) {
    container = document.createElement('div')
    container.id = NSPD_TOAST_CONTAINER_ID
    document.body.appendChild(container)
  }

  const widget = document.getElementById(NSPD_FLOATING_WIDGET_ID)
  const widgetBottom = widget?.getBoundingClientRect().bottom ?? 0
  const topPx = widgetBottom > 0 ? Math.round(widgetBottom + 16) : 152

  container.style.cssText = `
    position: fixed !important;
    top: ${topPx}px !important;
    left: 50% !important;
    right: auto !important;
    transform: translateX(-50%) !important;
    z-index: 9999999 !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: center !important;
    gap: 10px !important;
    pointer-events: none !important;
    font-family: "Yandex Sans Text", "YS Text", Arial, Helvetica, sans-serif !important;
  `

  const toast = document.createElement('div')
  const bg = TOAST_BG_COLORS[type] ?? '#333333'
  toast.style.cssText = `
    background: ${bg} !important;
    color: #ffffff !important;
    padding: 12px 20px !important;
    border-radius: 8px !important;
    font-size: 14px !important;
    font-weight: 500 !important;
    box-shadow: 0 4px 14px rgba(0,0,0,0.3) !important;
    max-width: 380px !important;
    text-align: center !important;
    pointer-events: auto !important;
    transition: opacity 0.3s ease, transform 0.3s ease !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 8px !important;
  `
  toast.textContent = message
  container.appendChild(toast)

  setTimeout(() => {
    toast.style.opacity = '0'
    toast.style.transform = 'translateY(-10px)'
    setTimeout(() => toast.remove(), 300)
  }, durationMs)
}

/** Создает стилизованную кнопку «В Блокнот картографа». */
export const createNspdUploadButton = (onUpload: () => void): HTMLButtonElement => {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = NSPD_ACTION_BUTTON_CLASS
  btn.style.cssText = `
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 8px !important;
    padding: 8px 16px !important;
    margin: 8px 0 !important;
    background-color: #fc0 !important;
    color: #000000 !important;
    border: none !important;
    border-radius: 6px !important;
    font-size: 13px !important;
    font-weight: 600 !important;
    cursor: pointer !important;
    box-shadow: 0 2px 6px rgba(0,0,0,0.2) !important;
    transition: background-color 0.2s ease, transform 0.1s ease !important;
    z-index: 99999 !important;
    position: relative !important;
    font-family: "Yandex Sans Text", "YS Text", Arial, Helvetica, sans-serif !important;
    line-height: 1.4 !important;
    visibility: visible !important;
    opacity: 1 !important;
  `
  btn.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;">
      <path d="M12 3v12m0-12-4 4m4-4 4 4M5 14v5h14v-5"/>
    </svg>
    <span style="font-weight:600;color:#000;">В Блокнот картографа</span>
  `

  btn.addEventListener('mouseenter', () => {
    btn.style.backgroundColor = '#f5b800'
  })
  btn.addEventListener('mouseleave', () => {
    btn.style.backgroundColor = '#fc0'
  })
  btn.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    onUpload()
  })

  return btn
}

/**
 * Галочка «Не закрывать вкладку» рядом с кнопкой выгрузки.
 *
 * Настройка общая для всех кнопок: и плавающий виджет, и кнопка в карточке
 * объекта закрывают вкладку одинаково. Галочка только показывает и меняет
 * состояние — решение принимает `dom_injector` при успешной выгрузке.
 */
const createKeepTabOpenToggle = ({
  keepTabOpen = false,
  onKeepTabOpenChange,
}: FloatingWidgetOptions): HTMLLabelElement => {
  const label = document.createElement('label')
  label.className = NSPD_KEEP_TAB_OPEN_CLASS
  label.style.cssText = `
    display: inline-flex !important;
    align-items: center !important;
    gap: 6px !important;
    font-size: 12px !important;
    font-weight: 500 !important;
    line-height: 1.2 !important;
    color: #111111 !important;
    cursor: pointer !important;
    user-select: none !important;
    white-space: nowrap !important;
    font-family: "Yandex Sans Text", "YS Text", Arial, Helvetica, sans-serif !important;
  `

  const input = document.createElement('input')
  input.type = 'checkbox'
  input.id = NSPD_KEEP_TAB_OPEN_INPUT_ID
  input.checked = keepTabOpen
  input.style.cssText = `
    width: 14px !important;
    height: 14px !important;
    margin: 0 !important;
    cursor: pointer !important;
    accent-color: #fc0 !important;
  `
  input.addEventListener('change', () => {
    onKeepTabOpenChange?.(input.checked)
  })

  const text = document.createElement('span')
  text.textContent = 'Не закрывать вкладку'

  label.append(input, text)
  return label
}

/** Синхронизирует галочку с сохранённой настройкой без перерисовки виджета. */
export const setFloatingWidgetKeepTabOpen = (keepTabOpen: boolean): void => {
  const input = document.getElementById(NSPD_KEEP_TAB_OPEN_INPUT_ID) as HTMLInputElement | null
  if (input) input.checked = keepTabOpen
}

/** Отображает или обновляет плавающий виджет с кнопкой действия в верхней части экрана карты. */
export const updateFloatingWidget = (
  identifier: string | null,
  onUpload: (identifier: string | null, btn: HTMLButtonElement) => void,
  options: FloatingWidgetOptions = {},
): void => {
  if (typeof document === 'undefined' || !document.body) return

  let widget = document.getElementById(NSPD_FLOATING_WIDGET_ID)
  if (!widget) {
    widget = document.createElement('div')
    widget.id = NSPD_FLOATING_WIDGET_ID
    widget.style.cssText = `
      position: fixed !important;
      top: 80px !important;
      left: 50% !important;
      transform: translateX(-50%) !important;
      z-index: 999999 !important;
      display: flex !important;
      align-items: center !important;
      gap: 10px !important;
      background: #ffffff !important;
      border: 2px solid #fc0 !important;
      border-radius: 8px !important;
      padding: 6px 14px !important;
      box-shadow: 0 4px 16px rgba(0,0,0,0.25) !important;
      font-family: "Yandex Sans Text", "YS Text", Arial, Helvetica, sans-serif !important;
    `
    document.body.appendChild(widget)
  }

  const currentKey = identifier ?? '__initial__'
  if (widget.dataset.activeCadNum === currentKey) return
  widget.dataset.activeCadNum = currentKey
  widget.style.display = 'flex'
  widget.innerHTML = ''

  const isCadastral = Boolean(identifier && CADASTRAL_NUMBER_REGEX.test(identifier))
  const isRegistry = Boolean(identifier && !isCadastral)

  if (isRegistry) {
    let labelEl = document.getElementById(NSPD_FLOATING_LABEL_ID)
    if (!labelEl) {
      labelEl = document.createElement('div')
      labelEl.id = NSPD_FLOATING_LABEL_ID
      widget.insertAdjacentElement('beforebegin', labelEl)
    }
    labelEl.style.cssText = `
      position: fixed !important;
      top: 50px !important;
      left: 50% !important;
      transform: translateX(-50%) !important;
      z-index: 999999 !important;
      background: #ffffff !important;
      border: 1px solid #ffd700 !important;
      border-radius: 6px !important;
      padding: 4px 12px !important;
      font-size: 13px !important;
      font-weight: 600 !important;
      color: #111111 !important;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2) !important;
      font-family: "Yandex Sans Text", "YS Text", Arial, Helvetica, sans-serif !important;
      pointer-events: auto !important;
      white-space: nowrap !important;
    `
    labelEl.textContent = `Реестровый номер: ${identifier}`
    labelEl.style.display = 'block'

    const uploadBtn = createNspdUploadButton(() => onUpload(identifier, uploadBtn))
    uploadBtn.style.setProperty('margin', '0', 'important')
    uploadBtn.style.setProperty('padding', '6px 14px', 'important')
    uploadBtn.style.setProperty('font-size', '13px', 'important')
    widget.appendChild(uploadBtn)
  } else {
    document.getElementById(NSPD_FLOATING_LABEL_ID)?.remove()

    if (isCadastral) {
      const label = document.createElement('span')
      label.style.cssText =
        'font-size: 13px !important; font-weight: 600 !important; color: #111111 !important;'
      label.textContent = identifier
      widget.appendChild(label)

      const uploadBtn = createNspdUploadButton(() => onUpload(identifier, uploadBtn))
      uploadBtn.style.setProperty('margin', '0', 'important')
      uploadBtn.style.setProperty('padding', '6px 12px', 'important')
      uploadBtn.style.setProperty('font-size', '12px', 'important')
      widget.appendChild(uploadBtn)
    } else {
      const uploadBtn = createNspdUploadButton(() => onUpload(null, uploadBtn))
      uploadBtn.style.setProperty('margin', '0', 'important')
      uploadBtn.style.setProperty('padding', '6px 14px', 'important')
      uploadBtn.style.setProperty('font-size', '13px', 'important')
      widget.appendChild(uploadBtn)
    }
  }

  // Галочка общая для всех вариантов виджета: она не зависит от того, выбран
  // объект по номеру, реестровый или ещё никакой.
  widget.appendChild(createKeepTabOpenToggle(options))
}
