/**
 * Экспорт выбранного объекта: пункт в нативном меню карточки.
 *
 * Пункт открывает модальный диалог экспорта с идентификатором и названием
 * объекта; сам объект загружается из API редактора по id.
 */
import { defineContentScript } from 'wxt/utils/define-content-script'
import { removeEditorMessage, showEditorMessage } from '@/lib/editor_toast'
import { createTranslator, readNativeLocale } from '@/lib/i18n'
import {
  findObjectMenuAnchor,
  NotebookExportDialog,
  NotebookExportObjectMenu,
} from '@/lib/notebook_export'

// noinspection JSUnusedGlobalSymbols
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_idle',

  main(ctx) {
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

    menu.start()

    ctx.onInvalidated(() => {
      menu.stop()
      exportDialog.teardown()
      removeEditorMessage()
    })
  },
})
