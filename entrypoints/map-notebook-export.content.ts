/**
 * Экспорт выбранного объекта из Блокнота: пункт в нативном меню карточки.
 *
 * Пункт открывает модальный диалог экспорта с датой активной записи и
 * идентификатором объекта; загрузка index.json идёт только на чтение через
 * background.
 */
import { defineContentScript } from 'wxt/utils/define-content-script'
import { removeEditorMessage, showEditorMessage } from '@/lib/editor_toast'
import { createTranslator, readNativeLocale } from '@/lib/i18n'
import {
  findObjectMenuAnchor,
  NotebookExportDialog,
  NotebookExportObjectMenu,
} from '@/lib/notebook_export'
import { readNotebookTargetDateIso } from '@/lib/notebook_trace_targets'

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
        exportDialog.open(
          {
            date: readNotebookTargetDateIso(document),
            objectId,
            title,
          },
          findObjectMenuAnchor(),
        )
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
