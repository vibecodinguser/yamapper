import { useCallback, useEffect, useState } from 'react'
import { browser } from 'wxt/browser'
import {
  applyColorVisionSchemeTo,
  COLOR_VISION_SCHEME_STORAGE_KEY,
  type ColorVisionScheme,
  getStoredColorVisionScheme,
  isColorVisionScheme,
  setStoredColorVisionScheme,
} from '@/lib/color_vision_scheme'

export const useColorVisionScheme = () => {
  const [scheme, setSchemeState] = useState<ColorVisionScheme | null>(null)
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(() => {
    const abortController = new AbortController()
    setIsLoaded(false)

    const loadState = async () => {
      try {
        const stored = await getStoredColorVisionScheme()
        if (!abortController.signal.aborted) {
          setSchemeState(stored)
          setIsLoaded(true)
        }
      } catch (error: unknown) {
        console.warn('[yamapper] load color vision scheme failed:', error)
        if (!abortController.signal.aborted) setIsLoaded(true)
      }
    }

    void loadState()

    return () => {
      abortController.abort()
    }
  }, [])

  useEffect(() => {
    const handleStorageChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area !== 'local' || !(COLOR_VISION_SCHEME_STORAGE_KEY in changes)) return
      const nextValue = changes[COLOR_VISION_SCHEME_STORAGE_KEY]?.newValue
      setSchemeState(isColorVisionScheme(nextValue) ? nextValue : null)
    }

    browser.storage.onChanged.addListener(handleStorageChange)
    return () => {
      browser.storage.onChanged.removeListener(handleStorageChange)
    }
  }, [])

  const setScheme = useCallback((nextScheme: ColorVisionScheme | null) => {
    const saveState = async () => {
      try {
        setSchemeState(nextScheme)
        applyColorVisionSchemeTo(document.documentElement, nextScheme)
        await setStoredColorVisionScheme(nextScheme)
      } catch (error: unknown) {
        console.warn('[yamapper] save color vision scheme failed:', error)
      }
    }

    void saveState()
  }, [])

  return { scheme, isLoaded, setScheme }
}
