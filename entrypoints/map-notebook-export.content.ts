/**
 * Экспорт выбранного объекта из Блокнота: пункт в нативном меню карточки.
 *
 * Пункт открывает компактное меню экспорта с датой активной записи и
 * идентификатором объекта; загрузка index.json идёт только на чтение через
 * background.
 */
import { defineContentScript } from 'wxt/utils/define-content-script'
import { removeEditorMessage, showEditorMessage } from '@/lib/editor_toast'
import { createTranslator, readNativeLocale } from '@/lib/i18n'
import {
  findObjectMenuAnchor,
  NotebookExportMenu,
  NotebookExportObjectMenu,
} from '@/lib/notebook_export'
import { readNotebookTargetDateIso } from '@/lib/notebook_trace_targets'

// noinspection JSUnusedGlobalSymbols
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_idle',

  main(ctx) {
    const getTranslator = () => createTranslator(readNativeLocale())
    const exportMenu = new NotebookExportMenu({
      getTranslator,
      notify: showEditorMessage,
    })
    const menu = new NotebookExportObjectMenu({
      getTranslator,
      onExport: ({ objectId, title }) => {
        const anchor = findObjectMenuAnchor()
        if (!anchor) return
        exportMenu.toggle(anchor, {
          date: readNotebookTargetDateIso(document),
          objectId,
          title,
        })
      },
    })

    menu.start()

    ctx.onInvalidated(() => {
      menu.stop()
      exportMenu.teardown()
      removeEditorMessage()
    })
  },
})
