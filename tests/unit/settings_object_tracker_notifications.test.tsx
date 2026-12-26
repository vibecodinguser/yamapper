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

  it('передаёт фильтр действий и интервал опроса', () => {
    const { controller, mocks } = makeController({ enabled: true })
    render(<ObjectTrackerNotificationSettings controller={controller} />, {
      wrapper: LocaleProvider,
    })

    expect(screen.queryByText('Какие правки уведомлять')).toBeNull()
    const deletedButton = screen.getByRole('button', { name: 'Удаление: Вкл.' })
    const actionsRow = deletedButton.closest('.settings-tracker-actions-list')
    expect(actionsRow?.classList.contains('nk-feedback-filters-view__filter-row')).toBe(true)
    expect(actionsRow?.classList.contains('nk-feedback-filters-view__task-types-filter')).toBe(true)
    expect(deletedButton.getAttribute('data-action')).toBe('deleted')
    expect(screen.getByLabelText('Интервал опроса').closest('.settings-tracker-actions-list')).toBe(
      actionsRow,
    )
    expect(deletedButton.classList.contains('nk-button')).toBe(true)
    expect(deletedButton.classList.contains('nk-button_theme_islands')).toBe(true)
    expect(deletedButton.classList.contains('nk-button_size_m')).toBe(true)
    expect(deletedButton.classList.contains('nk-button_checked')).toBe(true)
    expect(deletedButton.parentElement?.classList.contains('nk-checkbox_type_button')).toBe(true)
    const actionsGroup = screen.getByRole('group', { name: 'Какие правки уведомлять' })
    expect(actionsGroup.classList.contains('nk-checkbox-group_type_button')).toBe(true)
    expect(actionsGroup.classList.contains('nk-control-group')).toBe(true)
    expect(actionsGroup.contains(deletedButton)).toBe(true)
    expect(actionsGroup.querySelectorAll('button')).toHaveLength(3)
    expect(deletedButton.getAttribute('aria-pressed')).toBe('true')
    expect(deletedButton.querySelector('svg')).not.toBeNull()
    expect(screen.getAllByRole('button', { name: /: Вкл\.|: Выкл\./ })).toHaveLength(3)
    fireEvent.click(deletedButton)
    expect(mocks.setAction).toHaveBeenCalledWith('deleted', false)

    const pollSelect = screen.getByRole('combobox', { name: 'Интервал опроса' })
    expect(
      pollSelect.closest('.settings-tracker-poll-select')?.classList.contains('nk-select'),
    ).toBe(true)
    fireEvent.click(pollSelect)
    fireEvent.click(screen.getByRole('option', { name: 'Каждые 30 мин' }))
    expect(mocks.setPollInterval).toHaveBeenCalledWith(30)
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('раскрывает список интервалов вниз и отмечает текущий', () => {
    const { controller } = makeController({ pollIntervalMinutes: 60 })
    render(<ObjectTrackerNotificationSettings controller={controller} />, {
      wrapper: LocaleProvider,
    })

    const pollSelect = screen.getByRole('combobox', { name: 'Интервал опроса' })
    expect(pollSelect.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(pollSelect)

    expect(pollSelect.getAttribute('aria-expanded')).toBe('true')
    const popup = screen.getByRole('listbox').closest('.settings-tracker-poll-popup')
    expect(popup?.classList.contains('nk-popup_direction_bottom-left')).toBe(true)
    expect(
      screen.getByRole('option', { name: 'Каждые 60 мин' }).getAttribute('aria-selected'),
    ).toBe('true')

    fireEvent.keyDown(pollSelect, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('выбирает интервал с клавиатуры', () => {
    const { controller, mocks } = makeController({ pollIntervalMinutes: 15 })
    render(<ObjectTrackerNotificationSettings controller={controller} />, {
      wrapper: LocaleProvider,
    })

    const pollSelect = screen.getByRole('combobox', { name: 'Интервал опроса' })
    fireEvent.keyDown(pollSelect, { key: 'ArrowDown' })
    fireEvent.keyDown(pollSelect, { key: 'ArrowDown' })
    fireEvent.keyDown(pollSelect, { key: 'Enter' })
    expect(mocks.setPollInterval).toHaveBeenCalledWith(30)
  })

  it('показывает подсказки при наведении и фокусе', () => {
    const { controller } = makeController()
    render(<ObjectTrackerNotificationSettings controller={controller} />, {
      wrapper: LocaleProvider,
    })

    const deletedButton = screen.getByRole('button', { name: 'Удаление: Вкл.' })
    fireEvent.mouseEnter(deletedButton)
    expect(screen.getByRole('tooltip').textContent).toBe('Удаление: Вкл.')
    fireEvent.mouseLeave(deletedButton)
    expect(screen.queryByRole('tooltip')).toBeNull()

    const createdButton = screen.getByRole('button', { name: 'Создание: Вкл.' })
    fireEvent.focus(createdButton)
    expect(screen.getByRole('tooltip').textContent).toBe('Создание: Вкл.')
    fireEvent.blur(createdButton)
    expect(screen.queryByRole('tooltip')).toBeNull()

    const pollSelect = screen.getByRole('combobox', { name: 'Интервал опроса' })
    fireEvent.mouseEnter(pollSelect)
    expect(screen.getByRole('tooltip').textContent).toBe('Интервал опроса: Каждые 180 мин')
    fireEvent.click(pollSelect)
    expect(screen.queryByRole('tooltip')).toBeNull()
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
