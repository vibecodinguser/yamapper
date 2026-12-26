import { useCallback, useEffect, useState } from 'react'
import { browser } from 'wxt/browser'
import {
  AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY,
  getStoredAreaMeasureButtonEnabled,
  setStoredAreaMeasureButtonEnabled,
} from '@/lib/area_measure/settings'

export function useAreaMeasureButton() {
  const [isEnabled, setIsEnabledState] = useState(true)
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(function loadAreaMeasureButtonEffect() {
    const abortController = new AbortController()
    setIsLoaded(false)

    ;(async function load() {
      try {
        const enabled = await getStoredAreaMeasureButtonEnabled()
        if (!abortController.signal.aborted) {
          setIsEnabledState(enabled)
          setIsLoaded(true)
        }
      } catch (error: unknown) {
        console.warn('[yamapper] load area measure button setting failed:', error)
      }
    })()

    return function cleanup() {
      abortController.abort()
    }
  }, [])

  useEffect(function observeAreaMeasureStorageEffect() {
    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      area: string,
    ): void => {
      if (area !== 'local' || !(AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY in changes)) return
      const nextValue = changes[AREA_MEASURE_BUTTON_ENABLED_STORAGE_KEY]?.newValue
      if (nextValue === undefined) {
        setIsEnabledState(true)
        return
      }
      if (typeof nextValue === 'boolean') setIsEnabledState(nextValue)
    }

    browser.storage.onChanged.addListener(handleStorageChange)
    return function cleanup() {
      browser.storage.onChanged.removeListener(handleStorageChange)
    }
  }, [])

  const setIsEnabled = useCallback(function setIsEnabledCallback(enabled: boolean) {
    ;(async function persist() {
      try {
        setIsEnabledState(enabled)
        await setStoredAreaMeasureButtonEnabled(enabled)
      } catch (error: unknown) {
        console.warn('[yamapper] save area measure button setting failed:', error)
      }
    })()
  }, [])

  return { isEnabled, isLoaded, setIsEnabled }
}
