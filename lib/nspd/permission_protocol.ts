/**
 * Контракт запроса доступа к nspd.gov.ru с кнопки НСПД на карте.
 *
 * Кнопка живёт в контент-скрипте тулбара, а `permissions.request` в
 * контент-скрипте недоступен. Поэтому поверх кнопки, пока доступа нет, лежит
 * прозрачная страница расширения: клик попадает в неё, даёт ей жест
 * пользователя, и диалог браузера открывается сразу — без промежуточного
 * попапа настроек с кнопкой «Разрешить доступ».
 */

export const NSPD_PERMISSION_OVERLAY_ID = 'yamapper-nspd-permission-overlay'
export const NSPD_PERMISSION_READY_MESSAGE = 'NSPD_PERMISSION_READY'
export const NSPD_PERMISSION_GRANTED_MESSAGE = 'NSPD_PERMISSION_GRANTED'
export const NSPD_PERMISSION_DENIED_MESSAGE = 'NSPD_PERMISSION_DENIED'
export const NSPD_PERMISSION_CLICKED_MESSAGE = 'NSPD_PERMISSION_CLICKED'
export const NSPD_PERMISSION_HOVER_MESSAGE = 'NSPD_PERMISSION_HOVER'

/** Контент-скрипт → фон: выдан ли доступ к nspd.gov.ru. */
export const GET_NSPD_PERMISSIONS_ACTION = 'getNspdPermissions'
/** Фон → вкладки карты: доступ к nspd.gov.ru изменился. */
export const NSPD_PERMISSIONS_CHANGED_ACTION = 'nspdPermissionsChanged'
