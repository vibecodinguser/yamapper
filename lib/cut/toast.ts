/**
 * Сообщение инструмента разреза.
 *
 * Плашка общая для инструментов редактора (см. `lib/editor_toast.ts`): узел на
 * странице должен быть один, иначе сообщения разреза и сдвига накладываются.
 * Имена ниже — прежний контракт разреза; новые инструменты берут общие.
 */

export {
  EDITOR_TOAST_CSS as CUT_TOAST_CSS,
  EDITOR_TOAST_ID as CUT_TOAST_ID,
  EDITOR_TOAST_STYLE_ID as CUT_TOAST_STYLE_ID,
  removeEditorMessage as removeCutMessage,
  showEditorMessage as showCutMessage,
  TOAST_VISIBLE_MS,
} from '@/lib/editor_toast'
