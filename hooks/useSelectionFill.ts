/**
 * Настройки заливки выделенного объекта: загрузка, сохранение и поле ввода цвета.
 *
 * Изменения применяются сразу: цвет picker'а сохраняется при выборе, корректный
 * hex — по мере ввода. Пока ввод неполный, показываем ошибку и не трогаем
 * сохранённый цвет. Пустое поле возвращает цвет по умолчанию.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { browser } from 'wxt/browser'
import { useTranslate } from '@/hooks/useLocale'
import {
  createDefaultSelectionFillSettings,
  DEFAULT_SELECTION_FILL_COLOR,
  isSameSelectionFillSettings,
  normalizeSelectionFillColor,
  normalizeSelectionFillSettings,
  SELECTION_FILL_STORAGE_KEY,
  type SelectionFillSettings,
  toSelectionFillColorInputValue,
} from '@/lib/selection_fill'
import {
  getStoredSelectionFillSettings,
  setStoredSelectionFillSettings,
} from '@/lib/selection_fill/storage'

const toDraftInput = (settings: SelectionFillSettings): string =>
  toSelectionFillColorInputValue(settings.color)

export const useSelectionFill = () => {
  const t = useTranslate()
  const validationMessage = t('settings.selectionFillValidation')
  const [settings, setSettings] = useState<SelectionFillSettings>(() =>
    createDefaultSelectionFillSettings(),
  )
  const settingsRef = useRef(settings)
  const [draftInput, setDraftInput] = useState(() =>
    toSelectionFillColorInputValue(DEFAULT_SELECTION_FILL_COLOR),
  )
  const [validationError, setValidationError] = useState<string | null>(null)
  const [isLoaded, setIsLoaded] = useState(false)
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve())

  const persistSettings = useCallback((next: SelectionFillSettings): void => {
    settingsRef.current = next
    setSettings(next)
    saveQueueRef.current = saveQueueRef.current
      .then(() => setStoredSelectionFillSettings(next))
      .catch((error: unknown) => {
        console.warn('[yamapper] save selection fill settings failed:', error)
      })
  }, [])

  useEffect(function selectionFillLoadEffect() {
    let disposed = false

    const applyLoadedSettings = (next: SelectionFillSettings): void => {
      if (disposed) return
      settingsRef.current = next
      setSettings(next)
      setDraftInput(toDraftInput(next))
      setValidationError(null)
    }

    const loadTask = getStoredSelectionFillSettings()
      .then(applyLoadedSettings)
      .catch((error: unknown) => {
        console.warn('[yamapper] load selection fill settings failed:', error)
      })
      .finally(() => {
        if (!disposed) setIsLoaded(true)
      })
    void loadTask

    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      area: string,
    ): void => {
      if (area !== 'local' || !(SELECTION_FILL_STORAGE_KEY in changes)) return
      const next = normalizeSelectionFillSettings(changes[SELECTION_FILL_STORAGE_KEY]?.newValue)
      // Своё сохранение не должно затирать недописанный цвет в поле.
      if (isSameSelectionFillSettings(next, settingsRef.current)) return
      applyLoadedSettings(next)
    }

    browser.storage.onChanged.addListener(handleStorageChange)
    return () => {
      disposed = true
      browser.storage.onChanged.removeListener(handleStorageChange)
    }
  }, [])

  const setEnabled = useCallback(
    (enabled: boolean): void => {
      const current = settingsRef.current
      if (current.enabled === enabled) return
      persistSettings({ ...current, enabled })
    },
    [persistSettings],
  )

  const saveColor = useCallback(
    (color: string): void => {
      const current = settingsRef.current
      if (current.color === color) return
      persistSettings({ ...current, color })
    },
    [persistSettings],
  )

  const handleColorInputChange = useCallback(
    (value: string): void => {
      const input = toSelectionFillColorInputValue(value)
      setDraftInput(input)
      const trimmed = input.trim()

      if (!trimmed) {
        setValidationError(null)
        saveColor(DEFAULT_SELECTION_FILL_COLOR)
        return
      }

      const normalized = normalizeSelectionFillColor(trimmed)
      if (!normalized) {
        setValidationError(validationMessage)
        return
      }

      setValidationError(null)
      saveColor(normalized)
    },
    [saveColor, validationMessage],
  )

  const handleColorPickerChange = useCallback(
    (value: string): void => {
      const normalized = normalizeSelectionFillColor(value)
      if (!normalized) return
      setDraftInput(toSelectionFillColorInputValue(normalized))
      setValidationError(null)
      saveColor(normalized)
    },
    [saveColor],
  )

  return {
    settings,
    isLoaded,
    draftInput,
    validationError,
    setEnabled,
    handleColorInputChange,
    handleColorPickerChange,
  }
}
