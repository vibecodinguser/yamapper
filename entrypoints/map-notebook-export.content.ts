/**
 * Экспорт выбранного объекта: пункт в нативном меню карточки.
 *
 * Пункт открывает модальный диалог экспорта с идентификатором и названием
 * объекта; сам объект загружается из API редактора по id. Скрипт стартует на
 * `document_start`, чтобы успеть подписаться на CSRF-токен из MAIN world до
 * первых запросов приложения.
 */
import { defineContentScript } from 'wxt/utils/define-content-script'
import { removeEditorMessage, showEditorMessage } from '@/lib/editor_toast'
import { createTranslator, readNativeLocale } from '@/lib/i18n'
import {
  findObjectMenuAnchor,
  NotebookExportDialog,
  NotebookExportObjectMenu,
} from '@/lib/notebook_export'
import { installCsrfTokenListener } from '@/lib/object_tracker/csrf_token'

// noinspection JSUnusedGlobalSymbols
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_start',

  main(ctx) {
    const stopCsrfListener = installCsrfTokenListener()
    const getTranslator = () => createTranslator(readNativeLocale())
    const exportDialog = new NotebookExportDialog({
      getTranslator,
      notify: showEditorMessage,
    })
    const menu = new NotebookExportObjectMenu({
      getTranslator,
      onExport: ({ objectId, title }) => {
        exportDialog.open({ objectId, title }, findObjectMenuAnchor())
      },
    })

    const startMenu = (): void => {
      menu.start()
    }
    if (document.body) {
      startMenu()
    } else {
      document.addEventListener('DOMContentLoaded', startMenu, { once: true })
    }

    ctx.onInvalidated(() => {
      document.removeEventListener('DOMContentLoaded', startMenu)
      menu.stop()
      exportDialog.teardown()
      removeEditorMessage()
      stopCsrfListener()
    })
  },
})
