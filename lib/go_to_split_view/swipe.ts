/**
 * Управление ручкой шторки: перетаскивание указателем и клавиатурой.
 */
import { splitPositionFromClientX, stepSplitPosition } from '@/lib/go_to_split_view/core'
import { applySplitPosition } from '@/lib/go_to_split_view/dom'

export type SplitSwipeController = {
  getPosition: () => number
  setPosition: (position: number) => number
  dispose: () => void
}

const SWIPE_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End'])

export const attachSplitSwipeController = (
  handle: HTMLElement,
  initialPosition: number,
  onCommit: (position: number) => void,
): SplitSwipeController => {
  let position = applySplitPosition(initialPosition)
  let dragging = false
  let activePointerId: number | null = null

  const update = (next: number): void => {
    position = applySplitPosition(next)
  }

  const commit = (): void => {
    onCommit(position)
  }

  const handlePointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    dragging = true
    activePointerId = event.pointerId
    handle.setPointerCapture?.(event.pointerId)
    event.preventDefault()
    update(splitPositionFromClientX(event.clientX, window.innerWidth))
  }

  const handlePointerMove = (event: PointerEvent): void => {
    if (!dragging) return
    if (activePointerId !== null && event.pointerId !== activePointerId) return
    update(splitPositionFromClientX(event.clientX, window.innerWidth))
  }

  const handlePointerEnd = (event: PointerEvent): void => {
    if (!dragging) return
    if (activePointerId !== null && event.pointerId !== activePointerId) return
    dragging = false
    if (activePointerId !== null) {
      handle.releasePointerCapture?.(activePointerId)
    }
    activePointerId = null
    commit()
  }

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (!SWIPE_KEYS.has(event.key)) return
    event.preventDefault()
    update(stepSplitPosition(position, event.key))
    commit()
  }

  handle.addEventListener('pointerdown', handlePointerDown)
  handle.addEventListener('keydown', handleKeyDown)
  window.addEventListener('pointermove', handlePointerMove)
  window.addEventListener('pointerup', handlePointerEnd)
  window.addEventListener('pointercancel', handlePointerEnd)

  return {
    getPosition: () => position,
    setPosition: (next: number) => {
      update(next)
      return position
    },
    dispose: () => {
      handle.removeEventListener('pointerdown', handlePointerDown)
      handle.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerEnd)
      window.removeEventListener('pointercancel', handlePointerEnd)
    },
  }
}
