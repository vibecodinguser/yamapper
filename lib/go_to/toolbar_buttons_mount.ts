/**
 * Изолированные фабрики и обработчики вспомогательных кнопок тулбара (Сплит, Полигоны, Заметки).
 */
import {
  getLayersButton,
  getNotebookExportButton,
  getNotesButton,
  getNspdButton,
  getPolygonUploadButton,
  getServiceButton,
  getSplitButton,
  isSplitButtonSiblingOf,
  isToolbarButtonHoverTarget,
  showSplitButton,
} from '@/lib/go_to/toolbar_mount'
import { hideGoToTooltip, showGoToTooltip } from '@/lib/go_to_dom'
import { createSplitViewButton } from '@/lib/go_to_split_button'
import { toggleSplitView } from '@/lib/go_to_split_view'
import { GO_TO_BUTTON_HOVERED_CLASS } from '@/lib/go_to_styles'
import type { TranslateFn } from '@/lib/i18n'
import { createLayersButton } from '@/lib/layers/button'
import { closeLayersPopup, toggleLayersPopup } from '@/lib/layers/popup'
import { createNotebookExportButton } from '@/lib/notebook_export/button'
import { syncNotebookExportPermissionOverlay } from '@/lib/notebook_export/permission_overlay'
import { closeNotebookExportPopup, toggleNotebookExportPopup } from '@/lib/notebook_export/popup'
import { readNotebookTargetDateIso } from '@/lib/notebook_trace_targets'
import { createNotesButton } from '@/lib/notes_button'
import { notifyOpenNotesPanel, notifyToggleNotesPanel } from '@/lib/notes_panel/events'
import { syncNotesPermissionOverlay } from '@/lib/notes_permission/overlay'
import { buildNspdMapUrl, createNspdButton } from '@/lib/nspd/nspd_button'
import { openNspdTarget } from '@/lib/nspd/open_target'
import { syncNspdPermissionOverlay } from '@/lib/nspd/permission_overlay'
import { createPolygonUploadButton } from '@/lib/polygon_upload_button'
import { closePolygonUploadPopup, togglePolygonUploadPopup } from '@/lib/polygon_upload_popup'

interface ToolbarActionContext {
  getTranslator: () => TranslateFn
  onHideMenu: () => void
}

export const mountSplitButtonView = ({ getTranslator, onHideMenu }: ToolbarActionContext): void => {
  const goToServiceButton = getServiceButton()
  if (!goToServiceButton) return

  const existing = getSplitButton()
  if (existing && !isSplitButtonSiblingOf(existing, goToServiceButton)) {
    existing.remove()
  }

  if (!getSplitButton()) {
    const label = getTranslator()('map.splitView')
    const btn = createSplitViewButton(label)
    goToServiceButton.insertAdjacentElement('afterend', btn)
    const created = getSplitButton()
    if (created && !created.dataset.nmapSplitBound) {
      created.dataset.nmapSplitBound = 'true'
      created.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        onHideMenu()
        closePolygonUploadPopup()
        closeNotebookExportPopup()
        closeLayersPopup()
        toggleSplitView()
      })
      created.addEventListener('mouseover', (e) => {
        if (isToolbarButtonHoverTarget(created, e.target)) {
          created.classList.add(GO_TO_BUTTON_HOVERED_CLASS)
          showGoToTooltip(getTranslator()('map.splitView'), created, 'top')
        }
      })
      created.addEventListener('mouseout', (e) => {
        if (isToolbarButtonHoverTarget(created, e.target)) {
          created.classList.remove(GO_TO_BUTTON_HOVERED_CLASS)
          hideGoToTooltip()
        }
      })
    }
  }

  const existingButton = getSplitButton()
  if (existingButton && !existingButton.dataset.nmapSplitBound) {
    existingButton.dataset.nmapSplitBound = 'true'
    existingButton.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      onHideMenu()
      closePolygonUploadPopup()
      closeNotebookExportPopup()
      closeLayersPopup()
      toggleSplitView()
    })
  }

  showSplitButton()
}

export const mountPolygonUploadButtonView = ({
  getTranslator,
  onHideMenu,
}: ToolbarActionContext): void => {
  const serviceButton = getServiceButton()
  if (!serviceButton) return

  const insertAfter = getSplitButton() ?? serviceButton
  const existingButton = getPolygonUploadButton()
  if (existingButton && existingButton.previousElementSibling !== insertAfter) {
    closePolygonUploadPopup()
    existingButton.remove()
  }

  if (!getPolygonUploadButton()) {
    const label = getTranslator()('map.uploadPolygons')
    const button = createPolygonUploadButton(label)
    insertAfter.insertAdjacentElement('afterend', button)

    button.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      onHideMenu()
      closeNotebookExportPopup()
      closeLayersPopup()
      togglePolygonUploadPopup(button)
    })
    button.addEventListener('mouseover', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.add(GO_TO_BUTTON_HOVERED_CLASS)
        showGoToTooltip(getTranslator()('map.uploadPolygonsTooltip'), button, 'top')
      }
    })
    button.addEventListener('mouseout', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.remove(GO_TO_BUTTON_HOVERED_CLASS)
        hideGoToTooltip()
      }
    })
  }
}

export const mountNotesButtonView = ({ getTranslator, onHideMenu }: ToolbarActionContext): void => {
  const uploadButton = getPolygonUploadButton()
  if (!uploadButton) return

  const existingButton = getNotesButton()
  if (existingButton && existingButton.previousElementSibling !== uploadButton) {
    existingButton.remove()
  }

  if (!getNotesButton()) {
    const button = createNotesButton(getTranslator()('map.notes'))
    uploadButton.insertAdjacentElement('afterend', button)

    button.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      onHideMenu()
      closePolygonUploadPopup()
      closeNotebookExportPopup()
      closeLayersPopup()
      notifyToggleNotesPanel()
    })
    button.addEventListener('mouseover', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.add(GO_TO_BUTTON_HOVERED_CLASS)
        showGoToTooltip(getTranslator()('map.notes'), button, 'top')
      }
    })
    button.addEventListener('mouseout', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.remove(GO_TO_BUTTON_HOVERED_CLASS)
        hideGoToTooltip()
      }
    })
  }

  /*
   * Пока разрешений Яндекса нет, поверх кнопки лежит прозрачная страница
   * расширения: клик по ней — единственный способ получить жест для
   * `permissions.request` (в контент-скрипте API нет). После ответа на диалог
   * панель открывается тем же кликом.
   */
  syncNotesPermissionOverlay(getNotesButton(), {
    getLabel: () => getTranslator()('map.notes'),
    onResolved: () => {
      onHideMenu()
      closePolygonUploadPopup()
      notifyOpenNotesPanel()
    },
  })
}

export const mountNspdButtonView = ({ getTranslator, onHideMenu }: ToolbarActionContext): void => {
  const insertAfter =
    getNotesButton() ?? getPolygonUploadButton() ?? getSplitButton() ?? getServiceButton()
  if (!insertAfter) return

  const existingButton = getNspdButton()
  if (existingButton && existingButton.previousElementSibling !== insertAfter) {
    existingButton.remove()
  }

  const openNspdMap = (): void => {
    onHideMenu()
    closePolygonUploadPopup()
    closeNotebookExportPopup()
    closeLayersPopup()

    const nspdUrl =
      buildNspdMapUrl(window.location.href) ??
      'https://nspd.gov.ru/map?thematic=PKK&theme_id=1&baseLayerId=36347&is_copy_url=true&active_layers=36048'
    // Решение принимает background: сайт НСПД при выданном доступе или
    // настройки с кнопкой «Разрешить доступ», если доступа ещё нет.
    void openNspdTarget(nspdUrl)
  }

  if (!getNspdButton()) {
    const label = getTranslator()('map.openNspd')
    const button = createNspdButton(label)
    insertAfter.insertAdjacentElement('afterend', button)

    button.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      openNspdMap()
    })

    button.addEventListener('mouseover', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.add(GO_TO_BUTTON_HOVERED_CLASS)
        showGoToTooltip(getTranslator()('map.openNspd'), button, 'top')
      }
    })

    button.addEventListener('mouseout', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.remove(GO_TO_BUTTON_HOVERED_CLASS)
        hideGoToTooltip()
      }
    })
  }

  /*
   * Пока доступа к nspd.gov.ru нет, поверх кнопки лежит прозрачная страница
   * расширения: клик по ней сразу открывает диалог `permissions.request`.
   * После ответа тот же клик открывает сайт НСПД (при выдаче) или попап
   * настроек с подсветкой строки доступа (при отказе).
   */
  syncNspdPermissionOverlay(getNspdButton(), {
    getLabel: () => getTranslator()('map.openNspd'),
    onResolved: openNspdMap,
  })
}

export const mountNotebookExportButtonView = ({
  getTranslator,
  onHideMenu,
}: ToolbarActionContext): void => {
  const insertAfter =
    getNspdButton() ??
    getNotesButton() ??
    getPolygonUploadButton() ??
    getSplitButton() ??
    getServiceButton()
  if (!insertAfter) return

  const existingButton = getNotebookExportButton()
  if (existingButton && existingButton.previousElementSibling !== insertAfter) {
    closeNotebookExportPopup()
    existingButton.remove()
  }

  const openExport = (): void => {
    const button = getNotebookExportButton()
    if (!button) return
    onHideMenu()
    closePolygonUploadPopup()
    closeLayersPopup()
    toggleNotebookExportPopup(button, { date: readNotebookTargetDateIso(document) })
  }

  if (!getNotebookExportButton()) {
    const label = getTranslator()('map.exportNotebook')
    const button = createNotebookExportButton(label)
    button.title = label
    insertAfter.insertAdjacentElement('afterend', button)

    button.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      openExport()
    })
    button.addEventListener('mouseover', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.add(GO_TO_BUTTON_HOVERED_CLASS)
        showGoToTooltip(getTranslator()('map.exportNotebookTooltip'), button, 'top')
      }
    })
    button.addEventListener('mouseout', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.remove(GO_TO_BUTTON_HOVERED_CLASS)
        hideGoToTooltip()
      }
    })
  }

  syncNotebookExportPermissionOverlay(getNotebookExportButton(), {
    getLabel: () => getTranslator()('map.exportNotebook'),
    onResolved: openExport,
  })
}

export const mountLayersButtonView = ({
  getTranslator,
  onHideMenu,
}: ToolbarActionContext): void => {
  const insertAfter =
    getNotebookExportButton() ??
    getNspdButton() ??
    getNotesButton() ??
    getPolygonUploadButton() ??
    getSplitButton() ??
    getServiceButton()
  if (!insertAfter) return

  const existingButton = getLayersButton()
  if (existingButton && existingButton.previousElementSibling !== insertAfter) {
    closeLayersPopup()
    existingButton.remove()
  }

  const openLayers = (): void => {
    const button = getLayersButton()
    if (!button) return
    onHideMenu()
    closePolygonUploadPopup()
    closeNotebookExportPopup()
    toggleLayersPopup(button)
  }

  if (!getLayersButton()) {
    const label = getTranslator()('map.layers')
    const button = createLayersButton(label)
    insertAfter.insertAdjacentElement('afterend', button)

    button.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      openLayers()
    })
    button.addEventListener('mouseover', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.add(GO_TO_BUTTON_HOVERED_CLASS)
        showGoToTooltip(getTranslator()('map.layersTooltip'), button, 'top')
      }
    })
    button.addEventListener('mouseout', (e) => {
      if (isToolbarButtonHoverTarget(button, e.target)) {
        button.classList.remove(GO_TO_BUTTON_HOVERED_CLASS)
        hideGoToTooltip()
      }
    })
  }
}
