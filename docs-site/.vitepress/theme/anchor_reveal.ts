/**
 * Раскрывает аккордеон, внутри которого находится цель перехода по якорю.
 *
 * Разделы справки свёрнуты в `<details>`. При переходе по ссылке вида
 * `/guide/editor/#cut` браузер прокручивает к закрытому блоку, и человек видит
 * только заголовок — содержимое остаётся скрытым.
 *
 * Одних хуков роутера мало: VitePress перерисовывает содержимое после смены
 * маршрута и после гидратации, и открытый до этого `<details>` заменяется
 * закрытым. Поэтому цель ищется заново на каждое изменение DOM, но только в
 * коротком окне после перехода: иначе человек не смог бы закрыть раздел,
 * который читает.
 */

/** Сколько миллисекунд после перехода ещё дожидаемся отрисовки страницы. */
const REVEAL_WINDOW_MS = 3000

/** Время, до которого раскрытие разрешено. */
let revealUntil = 0

const decodeHash = (): string | null => {
  const { hash } = window.location
  if (!hash || hash.length < 2) return null

  const raw = hash.slice(1)
  try {
    return decodeURIComponent(raw)
  } catch {
    // Битая последовательность: ищем по сырому id, как это делает браузер.
    return raw
  }
}

/** Раскрывает `<details>` на пути к цели. Возвращает `true`, если что-то открыл. */
const revealAnchorTarget = (): boolean => {
  if (Date.now() > revealUntil) return false

  const id = decodeHash()
  if (!id) return false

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

  // Раскрытие меняет высоту страницы: позиция из первой прокрутки уезжает.
  if (opened) {
    target.scrollIntoView({ block: 'start' })
  }
  return opened
}

/** Открывает окно ожидания: следующий проход начнёт раскрывать. */
const scheduleReveal = (): void => {
  revealUntil = Date.now() + REVEAL_WINDOW_MS
  revealAnchorTarget()
}

export const installAnchorReveal = (): void => {
  // Гидратация и перерисовка страницы: содержимое появляется позже хуков
  // роутера, поэтому следим за DOM, а не за одним событием.
  const observer = new MutationObserver(() => {
    revealAnchorTarget()
  })
  observer.observe(document.body, { childList: true, subtree: true })

  window.addEventListener('hashchange', scheduleReveal)
  scheduleReveal()
}

/** Хук для смены маршрута внутри SPA: сбрасывает окно ожидания. */
export const revealAnchorAfterRouteChange = (): void => {
  scheduleReveal()
}
