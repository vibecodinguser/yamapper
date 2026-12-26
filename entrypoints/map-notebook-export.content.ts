/**
 * Экспорт выбранного объекта из Блокнота: пункт в нативном меню карточки.
 *
 * Пункт открывает попап экспорта с датой активной записи и идентификатором
 * объекта; загрузка index.json идёт только на чтение через background.
 */
import { defineContentScript } from 'wxt/utils/define-content-script'
import { createTranslator, readNativeLocale } from '@/lib/i18n'
import {
  findObjectMenuAnchor,
  NotebookExportObjectMenu,
  teardownNotebookExportPopup,
  toggleNotebookExportPopup,
} from '@/lib/notebook_export'
import { readNotebookTargetDateIso } from '@/lib/notebook_trace_targets'

// noinspection JSUnusedGlobalSymbols
export default defineContentScript({
  matches: ['https://n.maps.yandex.ru/*'],
  runAt: 'document_idle',

  main(ctx) {
    const menu = new NotebookExportObjectMenu({
      getTranslator: () => createTranslator(readNativeLocale()),
      onExport: ({ objectId, title }) => {
        const anchor = findObjectMenuAnchor()
        if (!anchor) return
        toggleNotebookExportPopup(anchor, {
          date: readNotebookTargetDateIso(document),
          objectId,
          title,
        })
      },
    })

    menu.start()

    ctx.onInvalidated(() => {
      menu.stop()
      teardownNotebookExportPopup()
    })
  },
})
