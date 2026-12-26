import { useCallback, useEffect, useState } from 'react'
import { browser } from 'wxt/browser'
import { notifyMapTabsAboutGoToMenu } from '@/lib/go_to_notify'
import {
  getStoredNotebookExportButtonEnabled,
  NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY,
  setStoredNotebookExportButtonEnabled,
} from '@/lib/notebook_export/button'

export function useNotebookExportButton() {
  const [isEnabled, setIsEnabledState] = useState(false)
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(function getIsEnabledEffect() {
    const abortController = new AbortController()
    setIsLoaded(false)

    ;(async function getIsEnabled() {
      try {
        const enabled = await getStoredNotebookExportButtonEnabled()
        if (!abortController.signal.aborted) {
          setIsEnabledState(enabled)
          setIsLoaded(true)
        }
      } catch (error: unknown) {
        console.warn('[yamapper] getIsEnabled failed:', error)
      }
    })()

    return function cleanup() {
      abortController.abort()
    }
  }, [])

  useEffect(function handleStorageChangeEffect() {
    const handleStorageChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area !== 'local' || !(NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY in changes)) return
      const nextValue = changes[NOTEBOOK_EXPORT_BUTTON_ENABLED_STORAGE_KEY]?.newValue
      if (typeof nextValue === 'boolean') {
        setIsEnabledState(nextValue)
      }
    }

    browser.storage.onChanged.addListener(handleStorageChange)
    return function cleanup() {
      browser.storage.onChanged.removeListener(handleStorageChange)
    }
  }, [])

  const setIsEnabled = useCallback(function setIsEnabledCallback(enabled: boolean) {
    ;(async function doAsync() {
      try {
        setIsEnabledState(enabled)
        await setStoredNotebookExportButtonEnabled(enabled)
        await notifyMapTabsAboutGoToMenu()
      } catch (error: unknown) {
        console.warn('[yamapper] notebook export button setting save failed:', error)
      }
    })()
  }, [])

  return { isEnabled, isLoaded, setIsEnabled }
}
