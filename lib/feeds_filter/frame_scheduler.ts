/**
 * Планирует вызов на следующий кадр (или через короткий таймер, если rAF нет).
 * Возвращает функцию отмены.
 */
export const scheduleFrame = (callback: () => void): (() => void) => {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    const frameId = window.requestAnimationFrame(() => {
      callback()
    })
    return () => window.cancelAnimationFrame(frameId)
  }

  const timeoutId = setTimeout(callback, 16)
  return () => clearTimeout(timeoutId)
}
