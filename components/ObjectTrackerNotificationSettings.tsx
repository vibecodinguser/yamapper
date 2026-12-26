import { SettingsToggleRow } from '@/components/SettingsToggleRow'
import { TrackerPollIntervalSelect } from '@/components/TrackerPollIntervalSelect'
import { useTranslate } from '@/hooks/useLocale'
import { useNativeTooltip } from '@/hooks/useNativeTooltip'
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

type IconShape = Readonly<{ d: string; evenodd?: boolean }>

/**
 * Дословные контуры нативных `nk-icon_id_add-bold`, `nk-icon_id_edit`,
 * `nk-icon_id_delete`. Одноцветные, как пиктограммы доступа в
 * `nk-bitmask-edit-control` карточки объекта.
 */
const ACTION_ICONS: Record<
  TrackerNotificationAction,
  Readonly<{ shapes: readonly IconShape[] }>
> = {
  created: {
    shapes: [{ d: 'M12 5h-2v5H5v2h5v5h2v-5h5v-2h-5z' }],
  },
  modified: {
    shapes: [
      {
        d: 'M18.054 2.654a.5.5 0 0 1 0-.708l.992-.992a.5.5 0 0 1 .708 0l1.292 1.292a.5.5 0 0 1 0 .708l-.992.992a.5.5 0 0 1-.708 0zM17 9.207a.5.5 0 0 1 .146-.353l1.427-1.427a.25.25 0 0 1 .427.177V17.5c0 .55-.95 1.5-1.5 1.5h-13c-.55 0-1.5-.95-1.5-1.5v-13C3 3.95 3.95 3 4.5 3h9.896a.25.25 0 0 1 .177.427l-1.427 1.427a.5.5 0 0 1-.353.146H5.5a.5.5 0 0 0-.5.5v11a.5.5 0 0 0 .5.5h11a.5.5 0 0 0 .5-.5z',
      },
      {
        d: 'M17.354 3.354a.5.5 0 0 0-.708 0l-6.563 6.563a.5.5 0 0 0-.12.195l-.647 1.94a.5.5 0 0 0 .633.632l1.939-.647a.5.5 0 0 0 .196-.12l6.562-6.563a.5.5 0 0 0 0-.708z',
      },
    ],
  },
  deleted: {
    shapes: [
      {
        d: 'M18 4a1 1 0 0 0-1-1h-4V2a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v1H5a1 1 0 0 0 0 2h12a1 1 0 0 0 1-1',
      },
      {
        d: 'M5 17V7a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10c0 1.1-.9 2-2 2H7c-1.1 0-2-.9-2-2m2.5 0a.5.5 0 0 1-.5-.5v-8a.5.5 0 0 1 .5-.5h7a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-.5.5z',
        evenodd: true,
      },
    ],
  },
}

const ACTION_CHECKBOX_CLASS =
  'nk-checkbox nk-checkbox_theme_islands nk-checkbox_size_m nk-checkbox_type_button settings-tracker-action-toggle-wrap'

const ACTION_BUTTON_CLASS =
  'nk-button nk-button_theme_islands nk-button_size_m settings-tracker-action-toggle'

const ICON_CLASS = 'nk-icon nk-icon_align_auto nk-bitmask-edit-control__icon settings-tracker-icon'

type ActionToggleProps = Readonly<{
  action: TrackerNotificationAction
  active: boolean
  label: string
  stateLabel: string
  disabled: boolean
  onToggle: () => void
}>

const ActionToggle = ({
  action,
  active,
  label,
  stateLabel,
  disabled,
  onToggle,
}: ActionToggleProps) => {
  const tooltipText = `${label}: ${stateLabel}`
  const { triggerProps, tooltip } = useNativeTooltip(tooltipText)
  const icon = ACTION_ICONS[action]

  return (
    <span className={ACTION_CHECKBOX_CLASS}>
      <button
        type="button"
        data-action={action}
        className={active ? `${ACTION_BUTTON_CLASS} nk-button_checked` : ACTION_BUTTON_CLASS}
        aria-pressed={active}
        aria-label={tooltipText}
        disabled={disabled}
        onClick={onToggle}
        {...triggerProps}
      >
        <svg className={ICON_CLASS} viewBox="0 0 22 22" aria-hidden="true" focusable="false">
          {icon.shapes.map(({ d, evenodd }) => (
            <path key={d} d={d} fillRule={evenodd ? 'evenodd' : undefined} />
          ))}
        </svg>
      </button>
      {tooltip}
    </span>
  )
}

type ObjectTrackerNotificationSettingsProps = {
  controller: ObjectTrackerNotificationsController
}

/**
 * Секция уведомлений трекера — как нативная `nk-section nk-section_level_2`
 * панели «Сообщения о неточностях»: разделитель с отступом 12px от краёв,
 * действия — `nk-checkbox-group_type_button` из кнопок 32×32, слитых в
 * `nk-control-group`, с одноцветными глифами, как «Доступен для» в карточке
 * объекта.
 * CSS редактора в iframe панели не подключён, вид задан в `uploader.css`.
 */
export const ObjectTrackerNotificationSettings = ({
  controller,
}: ObjectTrackerNotificationSettingsProps) => {
  const t = useTranslate()
  const { settings, isLoaded, permissionDenied, setEnabled, setAction, setPollInterval } =
    controller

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
    <div className="nk-section nk-section_level_2 settings-tracker-notifications">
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

      <div className="settings-tracker-actions-list nk-feedback-filters-view__filter-row nk-feedback-filters-view__task-types-filter">
        <fieldset
          className="nk-checkbox-group nk-checkbox-group_type_button nk-checkbox-group_theme_islands nk-checkbox-group_size_m nk-control-group settings-tracker-actions-group"
          aria-label={t('settings.objectTrackerActionsAria')}
        >
          {NOTIFICATION_ACTIONS.map((action) => {
            const active = settings.actions[action]
            return (
              <ActionToggle
                key={action}
                action={action}
                active={active}
                label={actionLabel(action)}
                stateLabel={
                  active
                    ? t('settings.objectTrackerActionOn')
                    : t('settings.objectTrackerActionOff')
                }
                disabled={!isLoaded}
                onToggle={() => {
                  void setAction(action, !active)
                }}
              />
            )
          })}
        </fieldset>

        <TrackerPollIntervalSelect
          id="settings-object-tracker-poll-interval"
          label={t('settings.objectTrackerPollInterval')}
          value={settings.pollIntervalMinutes}
          options={TRACKER_POLL_INTERVAL_OPTIONS}
          disabled={!isLoaded}
          formatOption={(minutes) => t('settings.objectTrackerPollIntervalOption', { minutes })}
          onChange={(minutes) => {
            void setPollInterval(minutes)
          }}
        />
      </div>
    </div>
  )
}
