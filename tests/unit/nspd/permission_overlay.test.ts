// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { GO_TO_BUTTON_HOVERED_CLASS } from '@/lib/go_to_styles'
import {
  destroyNspdPermissionOverlay,
  syncNspdPermissionOverlay,
} from '@/lib/nspd/permission_overlay'
import {
  GET_NSPD_PERMISSIONS_ACTION,
  NSPD_PERMISSION_CLICKED_MESSAGE,
  NSPD_PERMISSION_DENIED_MESSAGE,
  NSPD_PERMISSION_GRANTED_MESSAGE,
  NSPD_PERMISSION_HOVER_MESSAGE,
  NSPD_PERMISSION_OVERLAY_ID,
  NSPD_PERMISSIONS_CHANGED_ACTION,
} from '@/lib/nspd/permission_protocol'
import { getURL } from '@/tests/setup/browser_mock'

const getOverlay = (): HTMLIFrameElement | null =>
  document.getElementById(NSPD_PERMISSION_OVERLAY_ID) as HTMLIFrameElement | null

const createButton = (): HTMLButtonElement => {
  const button = document.createElement('button')
  button.id = 'nmapUploaderNspdButton'
  document.body.appendChild(button)
  return button
}

const emitFromOverlay = (data: Record<string, unknown>): void => {
  const frame = getOverlay()
  window.dispatchEvent(
    new MessageEvent('message', {
      data,
      source: frame?.contentWindow ?? null,
    }),
  )
}

describe('оверлей доступа к НСПД над кнопкой', () => {
  let onResolved: Mock<() => void>
  let runtimeListeners: ((message: Record<string, unknown>) => void)[]

  beforeEach(() => {
    onResolved = vi.fn()
    runtimeListeners = []
    getURL.mockReturnValue('about:blank')
    vi.spyOn(browser.runtime.onMessage, 'addListener').mockImplementation((listener) => {
      runtimeListeners.push(listener as unknown as (message: Record<string, unknown>) => void)
    })
  })

  afterEach(() => {
    destroyNspdPermissionOverlay()
    document.body.replaceChildren()
    vi.restoreAllMocks()
  })

  it('появляется над кнопкой и спрашивает состояние доступа у фона', async () => {
    const sendMessage = vi
      .spyOn(browser.runtime, 'sendMessage')
      .mockResolvedValue({ granted: false } as never)
    syncNspdPermissionOverlay(createButton(), { getLabel: () => 'Открыть в НСПД', onResolved })

    await vi.waitFor(() => expect(getOverlay()).not.toBeNull())
    expect(sendMessage).toHaveBeenCalledWith({ action: GET_NSPD_PERMISSIONS_ACTION })
    expect(getOverlay()?.src).toBe('about:blank')
    expect(getOverlay()?.style.opacity).toBe('0')
  })

  it('не появляется, когда доступ уже выдан', async () => {
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ granted: true } as never)
    syncNspdPermissionOverlay(createButton(), { getLabel: () => 'Открыть в НСПД', onResolved })

    await vi.waitFor(() => expect(browser.runtime.sendMessage).toHaveBeenCalled())
    expect(getOverlay()).toBeNull()
  })

  it('после выдачи доступа снимается и открывает цель кнопки', async () => {
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ granted: false } as never)
    syncNspdPermissionOverlay(createButton(), { getLabel: () => 'Открыть в НСПД', onResolved })
    await vi.waitFor(() => expect(getOverlay()).not.toBeNull())

    emitFromOverlay({ action: NSPD_PERMISSION_CLICKED_MESSAGE })
    emitFromOverlay({ action: NSPD_PERMISSION_GRANTED_MESSAGE })

    expect(getOverlay()).toBeNull()
    expect(onResolved).toHaveBeenCalledTimes(1)
  })

  it('после отказа снимается, но возвращается на следующий клик', async () => {
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ granted: false } as never)
    const button = createButton()
    syncNspdPermissionOverlay(button, { getLabel: () => 'Открыть в НСПД', onResolved })
    await vi.waitFor(() => expect(getOverlay()).not.toBeNull())

    emitFromOverlay({ action: NSPD_PERMISSION_CLICKED_MESSAGE })
    emitFromOverlay({ action: NSPD_PERMISSION_DENIED_MESSAGE })

    expect(getOverlay()).toBeNull()
    expect(onResolved).toHaveBeenCalledTimes(1)

    syncNspdPermissionOverlay(button, { getLabel: () => 'Открыть в НСПД', onResolved })
    await vi.waitFor(() => expect(getOverlay()).not.toBeNull())
  })

  it('снимается при выдаче в настройках и возвращается после отзыва', async () => {
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ granted: false } as never)
    syncNspdPermissionOverlay(createButton(), { getLabel: () => 'Открыть в НСПД', onResolved })
    await vi.waitFor(() => expect(getOverlay()).not.toBeNull())

    for (const listener of runtimeListeners) {
      listener({ action: NSPD_PERMISSIONS_CHANGED_ACTION, granted: true })
    }
    expect(getOverlay()).toBeNull()
    expect(onResolved).not.toHaveBeenCalled()

    for (const listener of runtimeListeners) {
      listener({ action: NSPD_PERMISSIONS_CHANGED_ACTION, granted: false })
    }
    await vi.waitFor(() => expect(getOverlay()).not.toBeNull())
  })

  it('подсвечивает нативную кнопку, пока курсор над оверлеем', async () => {
    vi.spyOn(browser.runtime, 'sendMessage').mockResolvedValue({ granted: false } as never)
    const button = createButton()
    syncNspdPermissionOverlay(button, { getLabel: () => 'Открыть в НСПД', onResolved })
    await vi.waitFor(() => expect(getOverlay()).not.toBeNull())

    emitFromOverlay({ action: NSPD_PERMISSION_HOVER_MESSAGE, hovered: true })
    expect(button.classList.contains(GO_TO_BUTTON_HOVERED_CLASS)).toBe(true)

    emitFromOverlay({ action: NSPD_PERMISSION_HOVER_MESSAGE, hovered: false })
    expect(button.classList.contains(GO_TO_BUTTON_HOVERED_CLASS)).toBe(false)
  })
})
