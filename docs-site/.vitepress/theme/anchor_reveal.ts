/**
 * Раскрывает аккордеон, внутри которого находится цель перехода по якорю.
 *
 * Разделы справки свёрнуты в `<details>`. При переходе по ссылке вида
 * `/guide/editor/#cut` браузер прокручивает к закрытому блоку, и человек видит
 * только заголовок — содержимое остаётся скрытым. Поэтому после смены маршрута
 * и при изменении хеша открываем все `<details>` на пути к цели и повторяем
 * прокрутку: раскрытие меняет высоту страницы, и позиция из первого прохода
 * уезжает.
 */
const revealAnchorTarget = (): void => {
  const { hash } = window.location
  if (!hash || hash.length < 2) return

  let id = hash.slice(1)
  try {
    id = decodeURIComponent(id)
  } catch {
    // Битую последовательность оставляем как есть: браузер ищет по сырому id.
  }

  const target = document.getElementById(id)
  if (!target) return

  let opened = false
  let node: HTMLElement | null = target
  while (node) {
    if (node instanceof HTMLDetailsElement && !node.open) {
      node.open = true
      opened = true
    }
    node = node.parentElement
  }

  if (opened) {
    target.scrollIntoView({ block: 'start' })
  }
}

export const installAnchorReveal = (): void => {
  // Первая загрузка страницы: контент уже в DOM, ждать смены маршрута нечего.
  requestAnimationFrame(revealAnchorTarget)
  window.addEventListener('hashchange', () => {
    requestAnimationFrame(revealAnchorTarget)
  })
}

/** Хук для смены маршрута внутри SPA: контент появляется после навигации. */
export const revealAnchorAfterRouteChange = (): void => {
  requestAnimationFrame(() => requestAnimationFrame(revealAnchorTarget))
}
