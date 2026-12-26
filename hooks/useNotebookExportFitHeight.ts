import { useEffect } from 'react'
import { NOTEBOOK_EXPORT_FIT_HEIGHT_MESSAGE } from '@/lib/notebook_export/protocol'

const postFitHeight = (height: number): void => {
  window.parent?.postMessage({ action: NOTEBOOK_EXPORT_FIT_HEIGHT_MESSAGE, height }, '*')
}

const measureContentHeight = (root: HTMLElement, panel: HTMLElement): number => {
  const style = getComputedStyle(root)
  const paddingTop = Number.parseFloat(style.paddingTop) || 0
  const paddingBottom = Number.parseFloat(style.paddingBottom) || 0
  return Math.ceil(panel.getBoundingClientRect().height + paddingTop + paddingBottom)
}

/** Просит хост попапа растянуть окно под содержимое. */
export const useNotebookExportFitHeight = (): void => {
  useEffect(function fitPopupHeight() {
    const root = document.querySelector<HTMLElement>('.notebook-export-popup-app')
    const panel = root?.querySelector<HTMLElement>('.notebook-export-panel')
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
