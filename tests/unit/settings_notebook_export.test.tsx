// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsTab } from '@/components/SettingsTab'
import { LocaleProvider } from '@/hooks/useLocale'

const noop = () => {}

const buildProps = (setIsEnabled = noop) => ({
  colorScheme: { scheme: null, isLoaded: true, setScheme: noop },
  selectionFill: {
    settings: { enabled: true, color: '#2e9d4f' },
    isLoaded: true,
    draftInput: '2e9d4f',
    validationError: null,
    setEnabled: noop,
    handleColorInputChange: noop,
    handleColorPickerChange: noop,
  },
  strokeColor: {
    inputValue: 'ff0000',
    effectiveColor: '#ff0000',
    validationError: null,
    applyStatus: 'idle' as const,
    isLoaded: true,
    isEnabled: true,
    setEnabled: noop,
    handleInputChange: noop,
  },
  reloadAfterUpload: { isEnabled: false, isLoaded: true, setIsEnabled: noop, canChange: true },
  splitViewButton: { isEnabled: true, isLoaded: true, setIsEnabled: noop },
  notesButton: { isEnabled: true, isLoaded: true, setIsEnabled: noop, permissionDenied: false },
  nspdButton: {
    isEnabled: false,
    isLoaded: true,
    setIsEnabled: noop,
    permissionDenied: null,
    requestAccess: noop,
  },
  notebookExportButton: { isEnabled: false, isLoaded: true, setIsEnabled },
  feedsFilter: { isEnabled: true, isLoaded: true, setIsEnabled: noop },
  objectTracker: { isEnabled: true, isLoaded: true, setIsEnabled: noop },
  pointCounter: { isEnabled: true, isLoaded: true, setIsEnabled: noop },
  goToLinks: {
    isMenuEnabled: true,
    isLoaded: true,
    items: [],
    setIsMenuEnabled: noop,
    setItemActive: noop,
    moveItemBy: noop,
    reorderItems: noop,
  },
})

afterEach(cleanup)

describe('SettingsTab: тумблер экспорта из Блокнота', () => {
  it('по умолчанию выключен и включает кнопку по клику', () => {
    const setIsEnabled = vi.fn()
    render(<SettingsTab {...buildProps(setIsEnabled)} />, { wrapper: LocaleProvider })

    const toggle = screen.getByRole('switch', { name: 'Экспорт данных из Блокнота' })
    expect(toggle.getAttribute('aria-checked')).toBe('false')

    fireEvent.click(toggle)
    expect(setIsEnabled).toHaveBeenCalledWith(true)
  })
})
