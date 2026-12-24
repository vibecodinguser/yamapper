import {
  NOTES_PERMISSION_CLICKED_MESSAGE,
  NOTES_PERMISSION_DENIED_MESSAGE,
  NOTES_PERMISSION_GRANTED_MESSAGE,
  NOTES_PERMISSION_HOVER_MESSAGE,
  NOTES_PERMISSION_READY_MESSAGE,
} from '@/lib/notes_permission/protocol'
import { mountPermissionOverlayPage } from '@/lib/permission_overlay/page'
import { requestYandexAccess } from '@/lib/yandex/disk_settings'

/**
 * Прозрачная страница над кнопкой заметок.
 *
 * Получает жест пользователя для запроса разрешений Яндекса и сообщает
 * результат в контент-скрипт через `postMessage` родительского окна.
 */
mountPermissionOverlayPage({
  targetId: 'notes-permission-target',
  messages: {
    ready: NOTES_PERMISSION_READY_MESSAGE,
    clicked: NOTES_PERMISSION_CLICKED_MESSAGE,
    hover: NOTES_PERMISSION_HOVER_MESSAGE,
    granted: NOTES_PERMISSION_GRANTED_MESSAGE,
    denied: NOTES_PERMISSION_DENIED_MESSAGE,
  },
  requestPermission: requestYandexAccess,
})
