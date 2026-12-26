// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '@/entrypoints/panel/App'

vi.mock('@/components/Header', () => ({ Header: () => null }))
vi.mock('@/components/SettingsTab', () => ({
  SettingsTab: () => <div data-testid="settings-tab" />,
}))
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: null,
    avatarDataUrl: null,
    isLoggingIn: false,
    handleLogin: vi.fn(),
    handleLogout: vi.fn(),
  }),
}))
vi.mock('@/hooks/useGoToLinks', () => ({ useGoToLinks: () => ({}) }))
vi.mock('@/hooks/useReloadAfterUpload', () => ({ useReloadAfterUpload: () => false }))
vi.mock('@/hooks/useSplitViewButton', () => ({ useSplitViewButton: () => false }))
vi.mock('@/hooks/useNotesButton', () => ({ useNotesButton: () => false }))
vi.mock('@/hooks/useNspdButton', () => ({ useNspdButton: () => false }))
vi.mock('@/hooks/useNotebookExportButton', () => ({
  useNotebookExportButton: () => ({ isEnabled: false, isLoaded: true, setIsEnabled: vi.fn() }),
}))
vi.mock('@/hooks/useFeedsFilter', () => ({
  useFeedsFilter: () => ({ isEnabled: true, isLoaded: true, setIsEnabled: vi.fn() }),
}))
vi.mock('@/hooks/useObjectTracker', () => ({
  useObjectTracker: () => ({ isEnabled: true, isLoaded: true, setIsEnabled: vi.fn() }),
}))
vi.mock('@/hooks/useObjectTrackerNotifications', () => ({
  useObjectTrackerNotifications: () => ({ settings: {}, isLoaded: true }),
}))
vi.mock('@/hooks/usePointCounter', () => ({
  usePointCounter: () => ({ isEnabled: true, isLoaded: true, setIsEnabled: vi.fn() }),
}))
vi.mock('@/hooks/useAreaMeasureButton', () => ({
  useAreaMeasureButton: () => ({ isEnabled: true, isLoaded: true, setIsEnabled: vi.fn() }),
}))
vi.mock('@/hooks/useStrokeColor', () => ({
  useStrokeColor: () => ({
    inputValue: '',
    effectiveColor: '#000000',
    validationError: null,
    applyStatus: 'idle',
    isLoaded: true,
    isEnabled: true,
    setEnabled: vi.fn(),
    handleInputChange: vi.fn(),
  }),
}))
vi.mock('@/hooks/useSelectionFill', () => ({
  useSelectionFill: () => ({
    settings: { enabled: true, color: '#2e9d4f' },
    isLoaded: true,
    draftInput: '2e9d4f',
    validationError: null,
    setEnabled: vi.fn(),
    handleColorInputChange: vi.fn(),
    handleColorPickerChange: vi.fn(),
  }),
}))

describe('panel App', () => {
  afterEach(cleanup)

  it('открывает настройки без заметок и кнопки перехода', () => {
    render(<App />)

    expect(screen.getByTestId('settings-tab')).toBeDefined()
    expect(screen.queryByTestId('notes-tab')).toBeNull()
    expect(screen.queryByRole('button', { name: 'tabs.openSettingsAria' })).toBeNull()
  })
})
