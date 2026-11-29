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

/** Возвращает `true`, если цель нашлась и обрабатывать больше нечего. */
const revealAnchorTarget = (): boolean => {
  const { hash } = window.location
  if (!hash || hash.length < 2) return true

  let id = hash.slice(1)
  try {
    id = decodeURIComponent(id)
  } catch {
    // Битую последовательность оставляем как есть: браузер ищет по сырому id.
  }

  const target = document.getElementById(id)
  if (!target) return false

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
  return true
}

/**
 * Повторяет попытку, пока цель не появится в DOM.
 *
 * Хук смены маршрута срабатывает раньше, чем Vue отрисует содержимое страницы,
 * поэтому одного прохода мало: ищем цель несколько кадров подряд. Предел нужен,
 * чтобы битый якорь не крутил цикл бесконечно.
 */
const revealWhenReady = (attempt = 0): void => {
  if (revealAnchorTarget()) return
  if (attempt >= 40) return
  window.setTimeout(() => revealWhenReady(attempt + 1), 50)
}

export const installAnchorReveal = (): void => {
  // Первая загрузка: контент появляется после гидратации, поэтому с задержкой.
  revealWhenReady()
  window.addEventListener('hashchange', () => revealWhenReady())
}

/** Хук для смены маршрута внутри SPA: контент появляется после навигации. */
export const revealAnchorAfterRouteChange = (): void => {
  revealWhenReady()
}
