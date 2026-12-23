// @vitest-environment happy-dom

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSmoothProgress } from '@/hooks/useSmoothProgress'

let nextFrameId = 0
let frames = new Map<number, FrameRequestCallback>()

const runFrame = (): void => {
  const callbacks = Array.from(frames.values())
  frames.clear()
  act(() => {
    for (const callback of callbacks) {
      callback(0)
    }
  })
}

const runFrames = (count: number): void => {
  for (let index = 0; index < count; index += 1) {
    runFrame()
  }
}

beforeEach(() => {
  nextFrameId = 0
  frames = new Map()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    nextFrameId += 1
    frames.set(nextFrameId, callback)
    return nextFrameId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id)
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useSmoothProgress', () => {
  it('плавно приближает процент к цели по кадрам', () => {
    const { result } = renderHook(() => useSmoothProgress())

    expect(result.current.progress).toBe(0)
    act(() => result.current.setProgressTarget(50))
    expect(result.current.progress).toBe(0)

    runFrame()
    expect(result.current.progress).toBeGreaterThan(0)
    expect(result.current.progress).toBeLessThan(50)

    runFrames(100)
    expect(result.current.progress).toBe(50)
  })

  it('не уменьшает цель, если пришло меньшее значение', () => {
    const { result } = renderHook(() => useSmoothProgress())

    act(() => result.current.setProgressTarget(60))
    runFrames(100)
    act(() => result.current.setProgressTarget(20))
    runFrames(10)

    expect(result.current.progress).toBe(60)
  })

  it('сбрасывает прогресс и останавливает анимацию', () => {
    const { result } = renderHook(() => useSmoothProgress())

    act(() => result.current.setProgressTarget(50))
    runFrame()
    act(() => result.current.resetProgress())

    expect(result.current.progress).toBe(0)
    expect(frames.size).toBe(0)

    runFrames(10)
    expect(result.current.progress).toBe(0)
  })
})
