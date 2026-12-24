import { requestNspdHostAccess } from '@/lib/nspd/content_scripts'
import {
  NSPD_PERMISSION_CLICKED_MESSAGE,
  NSPD_PERMISSION_DENIED_MESSAGE,
  NSPD_PERMISSION_GRANTED_MESSAGE,
  NSPD_PERMISSION_HOVER_MESSAGE,
  NSPD_PERMISSION_READY_MESSAGE,
} from '@/lib/nspd/permission_protocol'
import { mountPermissionOverlayPage } from '@/lib/permission_overlay/page'

/**
 * Прозрачная страница над кнопкой НСПД.
 *
 * Получает жест пользователя для запроса доступа к nspd.gov.ru и сообщает
 * результат в контент-скрипт через `postMessage` родительского окна.
 */
mountPermissionOverlayPage({
  targetId: 'nspd-permission-target',
  messages: {
    ready: NSPD_PERMISSION_READY_MESSAGE,
    clicked: NSPD_PERMISSION_CLICKED_MESSAGE,
    hover: NSPD_PERMISSION_HOVER_MESSAGE,
    granted: NSPD_PERMISSION_GRANTED_MESSAGE,
    denied: NSPD_PERMISSION_DENIED_MESSAGE,
  },
  requestPermission: requestNspdHostAccess,
})
