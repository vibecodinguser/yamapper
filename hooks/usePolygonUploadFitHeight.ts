import { useEffect } from 'react'
import { POLYGON_UPLOAD_FIT_HEIGHT_MESSAGE } from '@/lib/polygon_upload_protocol'

const postFitHeight = (height: number): void => {
  window.parent?.postMessage({ action: POLYGON_UPLOAD_FIT_HEIGHT_MESSAGE, height }, '*')
}

const measureContentHeight = (root: HTMLElement, panel: HTMLElement): number => {
  const style = getComputedStyle(root)
  const paddingTop = Number.parseFloat(style.paddingTop) || 0
  const paddingBottom = Number.parseFloat(style.paddingBottom) || 0
  return Math.ceil(panel.getBoundingClientRect().height + paddingTop + paddingBottom)
}

/**
 * Просит хост попапа растянуть окно под содержимое.
 *
 * Высота считается по `.tab-panel`, а не по самому попапу: он занимает
 * высоту iframe, и при уменьшении списка файлов `scrollHeight` не дал бы
 * окну сжаться обратно. Когда содержимое выше доступного места, хост
 * ограничивает окно краем экрана, а прокрутка появляется внутри страницы.
 */
export const usePolygonUploadFitHeight = (): void => {
  useEffect(function fitPopupHeight() {
    const root = document.querySelector<HTMLElement>('.polygon-upload-popup-app')
    const panel = root?.querySelector<HTMLElement>('.tab-panel')
    if (!root || !panel) {
      return
    }

    let frame = 0
    const post = (): void => {
      postFitHeight(measureContentHeight(root, panel))
    }

    post()

    if (typeof globalThis.ResizeObserver === 'undefined') {
      return
    }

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
