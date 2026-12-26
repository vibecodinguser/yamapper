import { useCallback, useEffect, useRef, useState } from 'react'
import { browser } from 'wxt/browser'
import {
  normalizeTrackerNotificationSettings,
  TRACKER_NOTIFICATION_SETTINGS_KEY,
  type TrackerNotificationAction,
  type TrackerNotificationSettings,
} from '@/lib/object_tracker/notifications'
import {
  hasNotificationsPermission,
  requestNotificationsPermission,
} from '@/lib/object_tracker/notifications_permission'
import {
  getTrackerNotificationSettings,
  setTrackerNotificationSettings,
} from '@/lib/object_tracker/storage'

export type ObjectTrackerNotificationsController = {
  settings: TrackerNotificationSettings
  isLoaded: boolean
  permissionDenied: boolean
  setEnabled: (enabled: boolean) => Promise<void>
  setAction: (action: TrackerNotificationAction, enabled: boolean) => Promise<void>
  setPollInterval: (minutes: number) => Promise<void>
}

const DEFAULT_NOTIFICATION_SETTINGS = normalizeTrackerNotificationSettings(undefined)

export const useObjectTrackerNotifications = (): ObjectTrackerNotificationsController => {
  const [settings, setSettings] = useState<TrackerNotificationSettings>(
    DEFAULT_NOTIFICATION_SETTINGS,
  )
  const settingsRef = useRef(settings)
  const [isLoaded, setIsLoaded] = useState(false)
  const [permissionDenied, setPermissionDenied] = useState(false)

  useEffect(function loadSettingsEffect() {
    const abortController = new AbortController()
    setIsLoaded(false)

    void (async function load() {
      try {
        const loaded = await getTrackerNotificationSettings()
        if (abortController.signal.aborted) return
        settingsRef.current = loaded
        setSettings(loaded)
        if (loaded.enabled) {
          const granted = await hasNotificationsPermission()
          if (!abortController.signal.aborted) {
            setPermissionDenied(!granted)
          }
        }
        if (!abortController.signal.aborted) {
          setIsLoaded(true)
        }
      } catch (error: unknown) {
        console.warn('[yamapper] load tracker notification settings failed:', error)
      }
    })()

    return function cleanup() {
      abortController.abort()
    }
  }, [])

  useEffect(function handleStorageChangeEffect() {
    const handleStorageChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area !== 'sync' || !(TRACKER_NOTIFICATION_SETTINGS_KEY in changes)) return
      const next = normalizeTrackerNotificationSettings(
        changes[TRACKER_NOTIFICATION_SETTINGS_KEY]?.newValue,
      )
      settingsRef.current = next
      setSettings(next)
      if (!next.enabled) setPermissionDenied(false)
    }

    browser.storage.onChanged.addListener(handleStorageChange)
    return function cleanup() {
      browser.storage.onChanged.removeListener(handleStorageChange)
    }
  }, [])

  const save = useCallback(
    async (
      updater: (current: TrackerNotificationSettings) => TrackerNotificationSettings,
    ): Promise<void> => {
      const next = updater(settingsRef.current)
      settingsRef.current = next
      setSettings(next)
      await setTrackerNotificationSettings(next)
    },
    [],
  )

  const setEnabled = useCallback(
    async function setEnabled(enabled: boolean): Promise<void> {
      if (enabled) {
        const granted = await requestNotificationsPermission()
        if (!granted) {
          setPermissionDenied(true)
          return
        }
        setPermissionDenied(false)
      } else {
        setPermissionDenied(false)
      }
      await save((current) => ({ ...current, enabled }))
    },
    [save],
  )

  const setAction = useCallback(
    async function setAction(action: TrackerNotificationAction, enabled: boolean): Promise<void> {
      await save((current) => ({
        ...current,
        actions: { ...current.actions, [action]: enabled },
      }))
    },
    [save],
  )

  const setPollInterval = useCallback(
    async function setPollInterval(minutes: number): Promise<void> {
      await save((current) => ({ ...current, pollIntervalMinutes: minutes }))
    },
    [save],
  )

  return {
    settings,
    isLoaded,
    permissionDenied,
    setEnabled,
    setAction,
    setPollInterval,
  }
}
