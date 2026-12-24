import { useCallback, useEffect, useRef, useState } from 'react'
import { browser } from 'wxt/browser'
import { useTranslate } from '@/hooks/useLocale'
import {
  DEFAULT_STROKE_COLOR,
  DEFAULT_STROKE_COLOR_ENABLED,
  getEffectiveStrokeColor,
  normalizeStrokeColor,
  resolveEffectiveStrokeColor,
  STROKE_COLOR_ENABLED_STORAGE_KEY,
  STROKE_COLOR_STORAGE_KEY,
  toStrokeColorInputValue,
} from '@/lib/stroke_color'
import { notifyMapTabsAboutStrokeColor } from '@/lib/stroke_color_notify'
import {
  getStoredStrokeColorEnabled,
  getStoredStrokeColorRaw,
  setStoredStrokeColorEnabled,
  setStoredStrokeColorRaw,
} from '@/lib/stroke_color_settings'

type ApplyStatus = 'idle' | 'success' | 'error'
type StorageChanges = Record<string, { newValue?: unknown }>

export const useStrokeColor = () => {
  const t = useTranslate()
  const strokeColorValidationMessage = t('settings.strokeColorValidation')
  const [inputValue, setInputValue] = useState('')
  const [effectiveColor, setEffectiveColor] = useState(DEFAULT_STROKE_COLOR)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [applyStatus, setApplyStatus] = useState<ApplyStatus>('idle')
  const [isLoaded, setIsLoaded] = useState(false)
  const [isEnabled, setIsEnabledState] = useState(DEFAULT_STROKE_COLOR_ENABLED)
  const enabledRef = useRef(isEnabled)
  const effectiveColorRef = useRef(effectiveColor)
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve())
  const lastRequestedRawRef = useRef<string | null>(null)
  const pendingSelfWritesRef = useRef<Map<string, number>>(new Map())

  const applyRawValue = useCallback(function applyRawValue(raw: string): void {
    const input = toStrokeColorInputValue(raw)
    const nextEffectiveColor = getEffectiveStrokeColor(input)
    lastRequestedRawRef.current = input
    effectiveColorRef.current = nextEffectiveColor
    setInputValue(input)
    setEffectiveColor(nextEffectiveColor)
    setValidationError(null)
  }, [])

  useEffect(
    function strokeColorLoadEffect() {
      let disposed = false

      const loadTask = Promise.all([getStoredStrokeColorRaw(), getStoredStrokeColorEnabled()])
        .then(([raw, enabled]) => {
          if (disposed) return
          enabledRef.current = enabled
          setIsEnabledState(enabled)
          applyRawValue(raw)
        })
        .finally(() => {
          if (!disposed) setIsLoaded(true)
        })

      void loadTask
      return () => {
        disposed = true
      }
    },
    [applyRawValue],
  )

  useEffect(
    function strokeColorStorageEffect() {
      const handleStorageChange = (changes: StorageChanges, area: string): void => {
        if (area !== 'local') return

        if (STROKE_COLOR_ENABLED_STORAGE_KEY in changes) {
          const nextValue = changes[STROKE_COLOR_ENABLED_STORAGE_KEY]?.newValue
          const nextEnabled =
            typeof nextValue === 'boolean' ? nextValue : DEFAULT_STROKE_COLOR_ENABLED
          if (nextEnabled !== enabledRef.current) {
            enabledRef.current = nextEnabled
            setIsEnabledState(nextEnabled)
            setApplyStatus('idle')
          }
        }

        if (!(STROKE_COLOR_STORAGE_KEY in changes)) return

        const nextValue = changes[STROKE_COLOR_STORAGE_KEY]?.newValue
        const nextRaw = toStrokeColorInputValue(typeof nextValue === 'string' ? nextValue : '')

        const pending = pendingSelfWritesRef.current.get(nextRaw)
        if (pending !== undefined) {
          if (pending <= 1) pendingSelfWritesRef.current.delete(nextRaw)
          else pendingSelfWritesRef.current.set(nextRaw, pending - 1)
          return
        }

        applyRawValue(nextRaw)
      }

      browser.storage.onChanged.addListener(handleStorageChange)
      return () => browser.storage.onChanged.removeListener(handleStorageChange)
    },
    [applyRawValue],
  )

  const requestApply = useCallback(function requestApply(raw: string): void {
    const storedRaw = toStrokeColorInputValue(raw)
    if (lastRequestedRawRef.current === storedRaw) return
    lastRequestedRawRef.current = storedRaw

    const pending = pendingSelfWritesRef.current.get(storedRaw) ?? 0
    pendingSelfWritesRef.current.set(storedRaw, pending + 1)

    saveQueueRef.current = saveQueueRef.current
      .then(async () => {
        try {
          const nextEffectiveColor = await setStoredStrokeColorRaw(storedRaw)
          const colorToApply = enabledRef.current ? nextEffectiveColor : DEFAULT_STROKE_COLOR
          const result = await notifyMapTabsAboutStrokeColor(colorToApply)
          setApplyStatus(result.ok ? 'success' : 'error')
        } catch (error: unknown) {
          console.warn('[yamapper] stroke color apply failed:', error)
          setApplyStatus('error')
        }
      })
      .catch(() => {
        // Очередь уже сообщила об ошибке; следующая запись должна продолжиться.
      })
  }, [])

  const setEnabled = useCallback(function setEnabledCallback(enabled: boolean): void {
    if (enabledRef.current === enabled) return
    enabledRef.current = enabled
    setIsEnabledState(enabled)
    setApplyStatus('idle')

    saveQueueRef.current = saveQueueRef.current
      .then(async () => {
        try {
          await setStoredStrokeColorEnabled(enabled)
          const colorToApply = resolveEffectiveStrokeColor(effectiveColorRef.current, enabled)
          const result = await notifyMapTabsAboutStrokeColor(colorToApply)
          setApplyStatus(result.ok ? 'success' : 'error')
        } catch (error: unknown) {
          console.warn('[yamapper] stroke color toggle failed:', error)
          setApplyStatus('error')
        }
      })
      .catch(() => {
        // Очередь уже сообщила об ошибке; следующая запись должна продолжиться.
      })
  }, [])

  const handleInputChange = useCallback(
    function handleInputChange(value: string): void {
      setApplyStatus('idle')
      setInputValue(value)

      const trimmed = value.trim()
      if (!trimmed) {
        setValidationError(null)
        effectiveColorRef.current = DEFAULT_STROKE_COLOR
        setEffectiveColor(DEFAULT_STROKE_COLOR)
        requestApply('')
        return
      }

      const normalized = normalizeStrokeColor(value)
      if (!normalized) {
        setValidationError(strokeColorValidationMessage)
        return
      }

      setValidationError(null)
      effectiveColorRef.current = normalized
      setEffectiveColor(normalized)
      requestApply(trimmed)
    },
    [requestApply, strokeColorValidationMessage],
  )

  return {
    inputValue,
    effectiveColor,
    validationError,
    applyStatus,
    isLoaded,
    isEnabled,
    setEnabled,
    handleInputChange,
  }
}
