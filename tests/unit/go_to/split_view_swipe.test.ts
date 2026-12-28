// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SPLIT_HANDLE_ID, SPLIT_POSITION_CSS_VAR } from '@/lib/go_to_split_view/core'
import { mountSplitDomElements } from '@/lib/go_to_split_view/dom'
import { attachSplitSwipeController } from '@/lib/go_to_split_view/swipe'

describe('ручка шторки раздельного вида', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    document.documentElement.className = ''
    document.documentElement.style.removeProperty(SPLIT_POSITION_CSS_VAR)
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1000 })
  })

  it('двигается клавиатурой и сообщает позицию только при изменении', () => {
    const dom = mountSplitDomElements('https://nakarte.me')
    const onCommit = vi.fn()
    const controller = attachSplitSwipeController(dom.handle, 50, onCommit)

    dom.handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(controller.getPosition()).toBe(55)
    expect(dom.handle.getAttribute('aria-valuenow')).toBe('55')
    expect(onCommit).toHaveBeenLastCalledWith(55)

    dom.handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    expect(controller.getPosition()).toBe(0)
    expect(onCommit).toHaveBeenLastCalledWith(0)

    dom.handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(controller.getPosition()).toBe(100)

    dom.handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(onCommit).toHaveBeenCalledTimes(3)

    controller.dispose()
  })

  it('перетаскивается указателем и фиксирует позицию при отпускании', () => {
    const dom = mountSplitDomElements('https://nakarte.me')
    const onCommit = vi.fn()
    const controller = attachSplitSwipeController(dom.handle, 50, onCommit)
    expect(dom.handle.id).toBe(SPLIT_HANDLE_ID)

    dom.handle.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: 250,
        bubbles: true,
      }),
    )
    expect(controller.getPosition()).toBe(25)
    expect(onCommit).not.toHaveBeenCalled()

    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, clientX: 600, bubbles: true }),
    )
    expect(controller.getPosition()).toBe(60)

    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 1, clientX: 600, bubbles: true }),
    )
    expect(onCommit).toHaveBeenLastCalledWith(60)

    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, clientX: 900, bubbles: true }),
    )
    expect(controller.getPosition()).toBe(60)

    controller.dispose()
  })

  it('ограничивает позицию краями экрана', () => {
    const dom = mountSplitDomElements('https://nakarte.me')
    const controller = attachSplitSwipeController(dom.handle, 50, vi.fn())

    controller.setPosition(-10)
    expect(controller.getPosition()).toBe(0)
    controller.setPosition(130)
    expect(controller.getPosition()).toBe(100)

    controller.dispose()
  })
})
