// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TranslateFn } from '@/lib/i18n'
import {
  NOTEBOOK_EXPORT_MENU_ITEM_CLASS,
  NOTEBOOK_EXPORT_OBJECT_MENU_STYLE_ID,
  NotebookExportObjectMenu,
} from '@/lib/notebook_export/object_menu'

const OBJECT_ID = '3470560507'
const OBJECT_TITLE = 'Участок дороги'

const buildPage = (): void => {
  document.body.innerHTML = `
    <div class="nk-app-view">
      <aside class="nk-sidebar-view nk-geoobject-viewer-view">
        <div class="nk-sidebar-header-view">
          <button class="nk-button"><span class="nk-icon nk-icon_id_more"><svg></svg></span></button>
          <div class="nk-sidebar-header-view__title">${OBJECT_TITLE}</div>
        </div>
      </aside>
    </div>
    <div class="nk-portal">
      <div class="nk-popup nk-popup_visible">
        <div class="nk-popup__content">
          <div class="nk-menu nk-menu_theme_islands nk-menu_size_m">
            <div class="nk-menu__group" role="group">
              <div class="nk-menu-item nk-menu-item_theme_islands nk-menu-item_size_m">Копировать</div>
              <div class="nk-menu-item nk-menu-item_theme_islands nk-menu-item_size_m">Поделиться</div>
              <div class="nmap-ot-menu-item nk-menu-item nk-menu-item_theme_islands nk-menu-item_size_m">Наблюдать</div>
            </div>
          </div>
        </div>
      </div>
      <div class="nk-popup nk-popup_visible">
        <div class="nk-popup__content">
          <div class="nk-menu nk-menu_theme_islands nk-menu_size_l">
            <div class="nk-menu__group" role="group">
              <div class="nk-menu-item nk-menu-item_theme_islands nk-menu-item_size_l">Справка</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `
}

const clickMoreIcon = (): void => {
  document.querySelector<HTMLElement>('.nk-icon_id_more')?.click()
}

const getMenuItem = (): HTMLElement | null =>
  document.querySelector<HTMLElement>(`.${NOTEBOOK_EXPORT_MENU_ITEM_CLASS}`)

describe('notebook_export: пункт «Экспортировать объект» в меню объекта', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.location.hash = `#!/objects/${OBJECT_ID}?z=14`
    buildPage()
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
    window.location.hash = ''
  })

  const createMenu = (onExport = vi.fn()) => {
    const translate = ((key: string) => key) as TranslateFn
    const menu = new NotebookExportObjectMenu({
      onExport,
      getTranslator: () => translate,
    })
    return { menu, onExport }
  }

  it('ставит пункт перед пунктом наблюдения и берёт id и название объекта', () => {
    const { menu } = createMenu()
    menu.start()

    clickMoreIcon()
    vi.advanceTimersByTime(800)

    const item = getMenuItem()
    const group = item?.parentElement
    expect(document.getElementById(NOTEBOOK_EXPORT_OBJECT_MENU_STYLE_ID)).not.toBeNull()
    expect(item?.textContent).toBe('notebookExport.menuExportObject')
    expect(item?.getAttribute('role')).toBe('menuitem')
    expect(item?.nextElementSibling?.classList.contains('nmap-ot-menu-item')).toBe(true)
    expect(group?.querySelector('.nmap-ot-menu-item')).not.toBeNull()

    menu.stop()
  })

  it('вызывает экспорт с контекстом объекта и закрывает меню', () => {
    const { menu, onExport } = createMenu()
    const bodyClick = vi.fn()
    document.body.addEventListener('click', bodyClick)
    menu.start()

    clickMoreIcon()
    vi.advanceTimersByTime(800)
    getMenuItem()?.click()

    expect(onExport).toHaveBeenCalledWith({ objectId: OBJECT_ID, title: OBJECT_TITLE })
    expect(bodyClick).toHaveBeenCalled()
    menu.stop()
  })

  it('не трогает меню справки и убирает пункт при остановке', () => {
    const { menu } = createMenu()
    menu.start()

    clickMoreIcon()
    vi.advanceTimersByTime(800)
    expect(getMenuItem()).not.toBeNull()
    const helpGroup = document.querySelectorAll<HTMLElement>('.nk-menu__group')[1]
    expect(helpGroup?.querySelector(`.${NOTEBOOK_EXPORT_MENU_ITEM_CLASS}`)).toBeNull()

    menu.stop()
    expect(getMenuItem()).toBeNull()
    expect(document.getElementById(NOTEBOOK_EXPORT_OBJECT_MENU_STYLE_ID)).toBeNull()
  })
})
