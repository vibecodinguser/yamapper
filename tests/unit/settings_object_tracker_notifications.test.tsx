// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ObjectTrackerNotificationSettings } from '@/components/ObjectTrackerNotificationSettings'
import { LocaleProvider } from '@/hooks/useLocale'
import {
  DEFAULT_TRACKER_NOTIFICATION_SETTINGS,
  type TrackerNotificationSettings,
} from '@/lib/object_tracker/notifications'

type Controller = Parameters<typeof ObjectTrackerNotificationSettings>[0]['controller']

const makeController = (
  overrides: Partial<TrackerNotificationSettings> = {},
): { controller: Controller; mocks: Record<string, ReturnType<typeof vi.fn>> } => {
  const mocks = {
    setEnabled: vi.fn(async () => {}),
    setAction: vi.fn(async () => {}),
    setPollInterval: vi.fn(async () => {}),
    setQuietHours: vi.fn(async () => {}),
  }
  return {
    controller: {
      settings: { ...DEFAULT_TRACKER_NOTIFICATION_SETTINGS, ...overrides },
      isLoaded: true,
      permissionDenied: false,
      ...mocks,
    },
    mocks,
  }
}

afterEach(cleanup)

describe('ObjectTrackerNotificationSettings', () => {
  it('показывает выключенные уведомления и передаёт переключение', () => {
    const { controller, mocks } = makeController()
    render(<ObjectTrackerNotificationSettings controller={controller} />, {
      wrapper: LocaleProvider,
    })

    const toggle = screen.getByRole('switch', { name: 'Уведомления о новых правках' })
    expect(toggle.getAttribute('aria-checked')).toBe('false')

    fireEvent.click(toggle)
    expect(mocks.setEnabled).toHaveBeenCalledWith(true)
  })

  it('передаёт фильтр действий, интервал и тихие часы', () => {
    const { controller, mocks } = makeController({
      enabled: true,
      quietHours: { enabled: true, start: '23:00', end: '08:00' },
    })
    render(<ObjectTrackerNotificationSettings controller={controller} />, {
      wrapper: LocaleProvider,
    })

    expect(screen.queryByText('Какие правки уведомлять')).toBeNull()
    expect(screen.getByRole('group', { name: 'Какие правки уведомлять' })).toBeDefined()
    const actionsRow = screen
      .getByRole('button', { name: 'Удаление: Вкл.' })
      .closest('.settings-tracker-actions-list')
    expect(actionsRow?.classList.contains('nk-feedback-filters-view__filter-row')).toBe(true)
    expect(actionsRow?.classList.contains('nk-feedback-filters-view__task-types-filter')).toBe(true)
    const deletedButton = screen.getByRole('button', { name: 'Удаление: Вкл.' })
    expect(deletedButton.getAttribute('data-action')).toBe('deleted')
    expect(deletedButton.classList.contains('nk-button')).toBe(true)
    expect(deletedButton.classList.contains('nk-button_theme_islands')).toBe(true)
    expect(deletedButton.classList.contains('nk-button_size_m')).toBe(true)
    expect(deletedButton.classList.contains('nk-button_checked')).toBe(true)
    expect(deletedButton.parentElement?.classList.contains('nk-select')).toBe(true)
    expect(
      deletedButton.parentElement?.classList.contains('nk-feedback-filters-task-types-selector'),
    ).toBe(true)
    expect(deletedButton.getAttribute('aria-pressed')).toBe('true')
    expect(deletedButton.querySelector('svg')).not.toBeNull()
    expect(screen.getAllByRole('button', { name: /: Вкл\.|: Выкл\./ })).toHaveLength(3)
    fireEvent.click(deletedButton)
    expect(mocks.setAction).toHaveBeenCalledWith('deleted', false)

    fireEvent.change(screen.getByLabelText('Интервал опроса'), { target: { value: '30' } })
    expect(mocks.setPollInterval).toHaveBeenCalledWith(30)
    expect(
      screen
        .getByLabelText('Интервал опроса')
        .closest('.settings-tracker-poll-select')
        ?.classList.contains('nk-select'),
    ).toBe(true)

    fireEvent.click(screen.getByRole('switch', { name: 'Тихие часы' }))
    expect(mocks.setQuietHours).toHaveBeenCalledWith({ enabled: false })

    fireEvent.change(screen.getByLabelText('С'), { target: { value: '22:00' } })
    expect(mocks.setQuietHours).toHaveBeenCalledWith({ start: '22:00' })
  })

  it('показывает ошибку, если разрешение на уведомления не выдано', () => {
    const { controller } = makeController()
    render(
      <ObjectTrackerNotificationSettings controller={{ ...controller, permissionDenied: true }} />,
      { wrapper: LocaleProvider },
    )

    expect(screen.getByRole('alert').textContent).toBe('Браузер не выдал разрешение на уведомления')
  })
})
