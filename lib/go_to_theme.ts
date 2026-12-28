import { observeNativeTheme, readNativeTheme } from '@/lib/native_theme'
import type { Theme } from '@/lib/theme'

const GO_TO_MENU_ITEM_HOVER_VAR = '--yamapper-menu-item-hover-bg'
const GO_TO_MENU_ITEM_ACTIVE_VAR = '--yamapper-menu-item-active-bg'
const GO_TO_MENU_ITEM_MUTED_VAR = '--yamapper-menu-item-muted-color'

const GO_TO_THEME_TARGETS =
  '.yamapper-popup:not(.yamapper-popup--tooltip), .yamapper-split, .yamapper-goto-layer'

type GoToThemeColors = {
  background: string
  color: string
  hoverBackground: string
  /** Фон выбранного пункта списка слоёв: в светлой теме нативный жёлтый. */
  activeBackground: string
  /** Цвет невыбранного пункта: в нативном попапе он приглушён. */
  mutedColor: string
  boxShadow: string
}

const GO_TO_THEME_LIGHT: GoToThemeColors = {
  background: '#ffffff',
  color: '#000000',
  // Подсветка строки — нативный жёлтый пункта меню редактора
  // (`--menu-item_theme_islands_hovered--bg-color`).
  hoverBackground: '#ffeb99',
  activeBackground: '#ffeb99',
  mutedColor: 'rgba(0, 0, 0, 0.3)',
  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.15)',
}

const GO_TO_THEME_DARK: GoToThemeColors = {
  background: '#333333',
  color: '#bfbfbf',
  hoverBackground: '#4d4d4d',
  activeBackground: '#4d4d4d',
  mutedColor: 'rgba(191, 191, 191, 0.55)',
  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.45)',
}

/**
 * Цвета go-to UI. Одинаковы во всех браузерах: фон `#45464f` был в Chrome
 * против `#333333` в Firefox — это то же расхождение, что убрано из панели
 * (`docs/checklists/panel-parity.md`), а не особенность браузера.
 */
export const resolveGoToThemeColors = (theme: Theme): GoToThemeColors =>
  theme === 'dark' ? GO_TO_THEME_DARK : GO_TO_THEME_LIGHT

const readGoToThemeColors = (): GoToThemeColors => {
  return resolveGoToThemeColors(readNativeTheme())
}

const isOverlaySplitRoot = (element: HTMLElement): boolean =>
  element.classList.contains('yamapper-split--overlay')

const applyThemeColors = (element: HTMLElement, colors: GoToThemeColors): void => {
  // Шторка лежит поверх НЯК на весь экран: непрозрачный фон и тень корня
  // закрыли бы левую часть с Народной картой.
  if (isOverlaySplitRoot(element)) {
    element.style.setProperty('background-color', 'transparent', 'important')
    element.style.setProperty('box-shadow', 'none', 'important')
  } else {
    element.style.setProperty('background-color', colors.background, 'important')
    element.style.setProperty('box-shadow', colors.boxShadow, 'important')
  }
  element.style.setProperty('color', colors.color, 'important')
  element.style.setProperty(GO_TO_MENU_ITEM_HOVER_VAR, colors.hoverBackground)
  element.style.setProperty(GO_TO_MENU_ITEM_ACTIVE_VAR, colors.activeBackground)
  element.style.setProperty(GO_TO_MENU_ITEM_MUTED_VAR, colors.mutedColor)
}

export const applyGoToTheme = (element: HTMLElement): void => {
  // Подсказка всегда тёмная: её цвета заданы в CSS и от темы не зависят.
  if (element.classList.contains('yamapper-popup--tooltip')) {
    return
  }
  const colors = readGoToThemeColors()
  applyThemeColors(element, colors)
}

export const syncGoToTheme = (): void => {
  const colors = readGoToThemeColors()
  for (const element of document.querySelectorAll<HTMLElement>(GO_TO_THEME_TARGETS)) {
    applyThemeColors(element, colors)
  }
  const tooltip = document.querySelector<HTMLElement>('.yamapper-popup--tooltip')
  if (tooltip) {
    applyGoToTheme(tooltip)
  }
}

let themeSyncTimer: ReturnType<typeof setTimeout> | undefined

const runScheduledThemeSync = (): void => {
  themeSyncTimer = undefined
  syncGoToTheme()
}

const scheduleSyncGoToTheme = (): void => {
  clearTimeout(themeSyncTimer)
  themeSyncTimer = setTimeout(runScheduledThemeSync, 0)
}

/** Следит за темой редактора и перекрашивает go-to UI на карте. */
export const observeGoToTheme = (): (() => void) => {
  const stopNativeTheme = observeNativeTheme(scheduleSyncGoToTheme)

  scheduleSyncGoToTheme()

  return () => {
    clearTimeout(themeSyncTimer)
    themeSyncTimer = undefined
    stopNativeTheme()
  }
}
