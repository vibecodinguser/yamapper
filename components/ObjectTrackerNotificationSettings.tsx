import { ChevronDown, Clock3, Pencil, Plus, Trash2 } from 'lucide-react'
import { SettingsToggleRow } from '@/components/SettingsToggleRow'
import { useTranslate } from '@/hooks/useLocale'
import type { ObjectTrackerNotificationsController } from '@/hooks/useObjectTrackerNotifications'
import {
  TRACKER_POLL_INTERVAL_OPTIONS,
  type TrackerNotificationAction,
} from '@/lib/object_tracker/notifications'

const NOTIFICATION_ACTIONS: readonly TrackerNotificationAction[] = [
  'created',
  'modified',
  'deleted',
]

const ACTION_SELECT_CLASS =
  'nk-select nk-select_theme_islands nk-select_size_m nk-feedback-filters-task-types-selector nk-feedback-filters-view__task-types-selector settings-tracker-action-toggle-wrap'

const ACTION_BUTTON_CLASS =
  'nk-button nk-button_theme_islands nk-button_size_m nk-select__button settings-tracker-action-toggle'

type ObjectTrackerNotificationSettingsProps = {
  controller: ObjectTrackerNotificationsController
}

export const ObjectTrackerNotificationSettings = ({
  controller,
}: ObjectTrackerNotificationSettingsProps) => {
  const t = useTranslate()
  const {
    settings,
    isLoaded,
    permissionDenied,
    setEnabled,
    setAction,
    setPollInterval,
    setQuietHours,
  } = controller

  const actionIcon = (action: TrackerNotificationAction) => {
    switch (action) {
      case 'created':
        return <Plus size={16} aria-hidden />
      case 'modified':
        return <Pencil size={16} aria-hidden />
      default:
        return <Trash2 size={16} aria-hidden />
    }
  }

  const actionLabel = (action: TrackerNotificationAction): string => {
    switch (action) {
      case 'created':
        return t('settings.objectTrackerActionCreated')
      case 'modified':
        return t('settings.objectTrackerActionModified')
      default:
        return t('settings.objectTrackerActionDeleted')
    }
  }

  return (
    <div className="settings-tracker-notifications">
      <SettingsToggleRow
        id="settings-object-tracker-notifications"
        variant="plain"
        title={t('settings.objectTrackerNotifications')}
        ariaLabel={t('settings.objectTrackerNotificationsAria')}
        checked={settings.enabled}
        disabled={!isLoaded}
        onChange={(checked) => {
          void setEnabled(checked)
        }}
      >
        {permissionDenied ? (
          <p className="settings-field-error" role="alert">
            {t('settings.objectTrackerNotificationsDenied')}
          </p>
        ) : null}
      </SettingsToggleRow>

      <fieldset
        className="settings-tracker-actions"
        aria-label={t('settings.objectTrackerActions')}
      >
        <div className="settings-tracker-actions-list nk-feedback-filters-view__filter-row nk-feedback-filters-view__task-types-filter">
          {NOTIFICATION_ACTIONS.map((action) => {
            const active = settings.actions[action]
            const label = actionLabel(action)
            const stateLabel = active
              ? t('settings.objectTrackerActionOn')
              : t('settings.objectTrackerActionOff')
            return (
              <span key={action} className={ACTION_SELECT_CLASS}>
                <button
                  type="button"
                  data-action={action}
                  className={
                    active ? `${ACTION_BUTTON_CLASS} nk-button_checked` : ACTION_BUTTON_CLASS
                  }
                  aria-pressed={active}
                  aria-label={`${label}: ${stateLabel}`}
                  title={`${label}: ${stateLabel}`}
                  disabled={!isLoaded}
                  onClick={() => {
                    void setAction(action, !active)
                  }}
                >
                  <span className="nk-button__text nk-select__text settings-tracker-action-toggle-icon">
                    {actionIcon(action)}
                  </span>
                </button>
              </span>
            )
          })}
        </div>
      </fieldset>

      <div className="settings-field settings-tracker-row">
        <span id="settings-object-tracker-poll-label">
          {t('settings.objectTrackerPollInterval')}
        </span>
        <span className="nk-select nk-select_theme_islands nk-select_size_m nk-feedback-filters-task-types-selector nk-feedback-filters-view__task-types-selector settings-tracker-poll-select">
          <Clock3 className="settings-tracker-poll-icon" size={16} aria-hidden />
          <select
            id="settings-object-tracker-poll-interval"
            className="settings-tracker-poll-native"
            value={settings.pollIntervalMinutes}
            disabled={!isLoaded}
            aria-labelledby="settings-object-tracker-poll-label"
            title={t('settings.objectTrackerPollIntervalOption', {
              minutes: settings.pollIntervalMinutes,
            })}
            onChange={(event) => {
              void setPollInterval(Number(event.target.value))
            }}
          >
            {TRACKER_POLL_INTERVAL_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {t('settings.objectTrackerPollIntervalOption', { minutes })}
              </option>
            ))}
          </select>
          <span className="nk-select__tick settings-tracker-poll-tick" aria-hidden>
            <ChevronDown size={12} />
          </span>
        </span>
      </div>

      <SettingsToggleRow
        id="settings-object-tracker-quiet-hours"
        variant="plain"
        title={t('settings.objectTrackerQuietHours')}
        ariaLabel={t('settings.objectTrackerQuietHoursAria')}
        checked={settings.quietHours.enabled}
        disabled={!isLoaded}
        onChange={(checked) => {
          void setQuietHours({ enabled: checked })
        }}
      />

      {settings.quietHours.enabled ? (
        <div className="settings-field settings-tracker-quiet-times">
          <label htmlFor="settings-object-tracker-quiet-start">
            {t('settings.objectTrackerQuietHoursStart')}
            <input
              id="settings-object-tracker-quiet-start"
              type="time"
              value={settings.quietHours.start}
              disabled={!isLoaded}
              onChange={(event) => {
                void setQuietHours({ start: event.target.value })
              }}
            />
          </label>
          <label htmlFor="settings-object-tracker-quiet-end">
            {t('settings.objectTrackerQuietHoursEnd')}
            <input
              id="settings-object-tracker-quiet-end"
              type="time"
              value={settings.quietHours.end}
              disabled={!isLoaded}
              onChange={(event) => {
                void setQuietHours({ end: event.target.value })
              }}
            />
          </label>
        </div>
      ) : null}
    </div>
  )
}
