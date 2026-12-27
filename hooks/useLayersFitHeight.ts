import { useEffect } from 'react'
import { LAYERS_FIT_HEIGHT_MESSAGE } from '@/lib/layers/protocol'

const postFitHeight = (height: number): void => {
  window.parent?.postMessage({ action: LAYERS_FIT_HEIGHT_MESSAGE, height }, '*')
}

const measureContentHeight = (root: HTMLElement, panel: HTMLElement): number => {
  const style = getComputedStyle(root)
  const paddingTop = Number.parseFloat(style.paddingTop) || 0
  const paddingBottom = Number.parseFloat(style.paddingBottom) || 0
  return Math.ceil(panel.getBoundingClientRect().height + paddingTop + paddingBottom)
}

/** Просит хост попапа растянуть окно под содержимое. */
export const useLayersFitHeight = (): void => {
  useEffect(function fitPopupHeight() {
    const root = document.querySelector<HTMLElement>('.layers-popup-app')
    const panel = root?.querySelector<HTMLElement>('.layers-panel')
    if (!root || !panel) return

    let frame = 0
    const post = (): void => {
      postFitHeight(measureContentHeight(root, panel))
    }
    post()

    if (typeof globalThis.ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(post)
    })
    observer.observe(panel)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [])
}
