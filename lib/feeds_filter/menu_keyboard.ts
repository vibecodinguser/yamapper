export interface MenuKeyboardController {
  /** Переводит фокус на выбранный пункт (или первый, если выбранного нет). */
  focusSelected: () => void
}

interface MenuKeyboardOptions {
  menu: HTMLElement
  trigger: HTMLElement
  onEscape: () => void
}

const getMenuItems = (menu: HTMLElement): HTMLElement[] =>
  Array.from(menu.querySelectorAll<HTMLElement>('[role="option"]'))

/**
 * Клавиатурная навигация по списку role="option": стрелки, Home/End, Enter/Space.
 * Escape закрывает попап и возвращает фокус на кнопку-триггер.
 */
export const attachMenuKeyboardNavigation = ({
  menu,
  trigger,
  onEscape,
}: MenuKeyboardOptions): MenuKeyboardController => {
  getMenuItems(menu).forEach((item) => {
    item.tabIndex = -1
  })

  const focusItem = (items: HTMLElement[], index: number): void => {
    const item = items[index]
    if (!item) return
    items.forEach((candidate) => {
      candidate.tabIndex = candidate === item ? 0 : -1
    })
    item.focus()
  }

  const focusSelected = (): void => {
    const items = getMenuItems(menu)
    if (items.length === 0) return
    const selectedIndex = items.findIndex((item) => item.getAttribute('aria-selected') === 'true')
    focusItem(items, selectedIndex >= 0 ? selectedIndex : 0)
  }

  menu.addEventListener('keydown', (event: KeyboardEvent) => {
    const items = getMenuItems(menu)
    if (items.length === 0) return

    const active = document.activeElement
    const activeIndex = active instanceof HTMLElement ? items.indexOf(active) : -1

    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onEscape()
      trigger.focus()
      return
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const direction = event.key === 'ArrowDown' ? 1 : -1
      if (activeIndex >= 0) {
        focusItem(items, (activeIndex + direction + items.length) % items.length)
        return
      }
      const selectedIndex = items.findIndex((item) => item.getAttribute('aria-selected') === 'true')
      focusItem(items, selectedIndex >= 0 ? selectedIndex : direction > 0 ? 0 : items.length - 1)
      return
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      focusItem(items, event.key === 'Home' ? 0 : items.length - 1)
      return
    }

    if ((event.key === 'Enter' || event.key === ' ') && activeIndex >= 0) {
      event.preventDefault()
      items[activeIndex].click()
    }
  })

  return { focusSelected }
}
