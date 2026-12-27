import type { TranslateFn } from '@/lib/i18n'
import { parseStaticSvg } from '@/lib/parse_static_svg'
import { STATUS_FILTER_OPTIONS } from './constants'
import type { FeedStats, FeedStatusId } from './core'
import { getFeedsFilterTranslator } from './translator'

interface DropdownButtonElements {
  selectHost: HTMLSpanElement
  button: HTMLButtonElement
  buttonLabel: HTMLSpanElement
  buttonCount: HTMLSpanElement
  buttonIcon: HTMLSpanElement
  buttonSpinner: HTMLSpanElement
}

/**
 * Создает DOM структуру селекта фильтра статусов Народной карты (кнопка, иконка, лейбл, счетчик, спиннер).
 */
export const createDropdownButtonElements = (
  selectId: string,
  translate: TranslateFn = getFeedsFilterTranslator(),
): DropdownButtonElements => {
  const selectHost = document.createElement('span')
  selectHost.id = selectId
  selectHost.className =
    'nk-select nk-select_theme_islands nk-select_size_m nmap-feeds-status-select'

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'nk-button nk-button_theme_islands nk-button_size_m nk-select__button'
  button.setAttribute('aria-haspopup', 'listbox')
  button.setAttribute('aria-expanded', 'false')
  button.setAttribute('aria-label', translate('feedsFilter.statusFilterAria'))

  const textSpan = document.createElement('span')
  textSpan.className = 'nk-button__text nk-select__text'

  const buttonSpinner = document.createElement('span')
  buttonSpinner.className = 'nmap-feeds-button-spinner nmap-hidden'
  buttonSpinner.style.display = 'none'
  buttonSpinner.setAttribute('hidden', 'true')
  buttonSpinner.setAttribute('aria-hidden', 'true')
  textSpan.appendChild(buttonSpinner)

  const buttonIcon = document.createElement('span')
  buttonIcon.className = 'nk-icon nmap-hidden'
  buttonIcon.style.display = 'none'
  buttonIcon.setAttribute('hidden', 'true')
  buttonIcon.setAttribute('aria-hidden', 'true')
  textSpan.appendChild(buttonIcon)

  const buttonLabel = document.createElement('span')
  buttonLabel.className = 'nmap-feeds-button-label'
  buttonLabel.textContent = translate('feedsFilter.allStatuses')
  textSpan.appendChild(buttonLabel)

  const buttonCount = document.createElement('span')
  buttonCount.className = 'nmap-status-count-badge'
  buttonCount.textContent = '0'
  textSpan.appendChild(buttonCount)

  button.appendChild(textSpan)

  const tickSpan = document.createElement('span')
  tickSpan.className = 'nk-select__tick'
  tickSpan.setAttribute('aria-hidden', 'true')
  button.appendChild(tickSpan)

  selectHost.appendChild(button)

  return {
    selectHost,
    button,
    buttonLabel,
    buttonCount,
    buttonIcon,
    buttonSpinner,
  }
}

/**
 * Управляет видимостью спиннера на кнопке селекта.
 */
export const setDropdownButtonLoading = (
  elements: Pick<DropdownButtonElements, 'buttonSpinner'>,
  isLoading: boolean,
): void => {
  if (isLoading) {
    elements.buttonSpinner.classList.remove('nmap-hidden')
    elements.buttonSpinner.removeAttribute('hidden')
    elements.buttonSpinner.style.display = 'inline-block'
  } else {
    elements.buttonSpinner.classList.add('nmap-hidden')
    elements.buttonSpinner.setAttribute('hidden', 'true')
    elements.buttonSpinner.style.display = 'none'
  }
}

/**
 * Обновляет иконку, лейбл и счетчик на кнопке фильтра в соответствии со статусом.
 */
export const updateDropdownButtonDisplay = (
  elements: Pick<DropdownButtonElements, 'buttonLabel' | 'buttonCount' | 'buttonIcon'>,
  status: FeedStatusId,
  latestStats: FeedStats,
  translate: TranslateFn = getFeedsFilterTranslator(),
): void => {
  const option = STATUS_FILTER_OPTIONS.find((opt) => opt.id === status)
  if (!option) {
    return
  }

  const label = translate(option.labelKey)
  if (elements.buttonLabel.textContent !== label) {
    elements.buttonLabel.textContent = label
  }

  const iconKey = `${option.iconClass ?? ''}|${option.svgMarkup ?? ''}`
  if (elements.buttonIcon.dataset.filterIconKey !== iconKey) {
    elements.buttonIcon.dataset.filterIconKey = iconKey
    if (option.iconClass && option.svgMarkup) {
      elements.buttonIcon.className = option.iconClass
      elements.buttonIcon.replaceChildren(parseStaticSvg(option.svgMarkup))
      elements.buttonIcon.classList.remove('nmap-hidden')
      elements.buttonIcon.removeAttribute('hidden')
      elements.buttonIcon.style.display = 'inline-flex'
    } else {
      elements.buttonIcon.className = 'nk-icon nmap-hidden'
      elements.buttonIcon.replaceChildren()
      elements.buttonIcon.setAttribute('hidden', 'true')
      elements.buttonIcon.style.display = 'none'
    }
  }

  let countValue = latestStats.total
  if (status === 'published') countValue = latestStats.published
  else if (status === 'green') countValue = latestStats.green
  else if (status === 'yellow') countValue = latestStats.yellow
  else if (status === 'red') countValue = latestStats.red

  const countText = String(countValue)
  if (elements.buttonCount.textContent !== countText) {
    elements.buttonCount.textContent = countText
  }
}
