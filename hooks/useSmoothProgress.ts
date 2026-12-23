import { useCallback, useEffect, useRef, useState } from 'react'

export type SmoothProgress = {
  progress: number
  setProgressTarget: (value: number) => void
  resetProgress: () => void
}

export function useSmoothProgress(): SmoothProgress {
  const [progress, setProgress] = useState(0)
  const progressValueRef = useRef(0)
  const progressTargetRef = useRef(0)
  const progressFrameRef = useRef<number | null>(null)

  const stopProgressAnimation = useCallback(function stopProgressAnimation(): void {
    if (progressFrameRef.current !== null) {
      cancelAnimationFrame(progressFrameRef.current)
      progressFrameRef.current = null
    }
  }, [])

  const animateProgress = useCallback(function animateProgress(): void {
    const target = progressTargetRef.current
    const current = progressValueRef.current
    const difference = target - current
    if (Math.abs(difference) < 0.05) {
      progressValueRef.current = target
      setProgress(target)
      progressFrameRef.current = null
      return
    }

    progressValueRef.current = current + difference * 0.12
    setProgress(progressValueRef.current)
    progressFrameRef.current = requestAnimationFrame(animateProgress)
  }, [])

  const setProgressTarget = useCallback(
    function setProgressTarget(value: number): void {
      const clamped = Math.min(100, Math.max(progressValueRef.current, value))
      progressTargetRef.current = clamped
      if (typeof requestAnimationFrame === 'undefined') {
        progressValueRef.current = clamped
        setProgress(clamped)
        return
      }
      if (progressFrameRef.current === null) {
        progressFrameRef.current = requestAnimationFrame(animateProgress)
      }
    },
    [animateProgress],
  )

  const resetProgress = useCallback(
    function resetProgress(): void {
      stopProgressAnimation()
      progressValueRef.current = 0
      progressTargetRef.current = 0
      setProgress(0)
    },
    [stopProgressAnimation],
  )

  useEffect(
    function cleanupProgressAnimation(): () => void {
      return stopProgressAnimation
    },
    [stopProgressAnimation],
  )

  return {
    progress,
    setProgressTarget,
    resetProgress,
  }
}
