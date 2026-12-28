/**
 * Фасад для режима разделенного экрана (Go To Split View).
 * Реализует конечный автомат состояний и детерминированную синхронизацию вьюпорта.
 */

import { getOwnedElementById } from '@/lib/go_to/ownership'
import type { MapLocation } from '@/lib/go_to_link'
import { buildNakarteUrl } from '@/lib/go_to_map_sync'
import {
  applySplitLayout,
  applySplitLayoutMode,
  applySplitPosition,
  attachSplitSwipeController,
  clearSplitLayout,
  getStoredNakarteViewSettings,
  getStoredSplitViewPreferences,
  LEFT_CURSOR_OVERLAY_CLASS,
  mountSplitControls,
  mountSplitDomElements,
  mountSplitNoticeBanner,
  RIGHT_CURSOR_OVERLAY_CLASS,
  readNmapsLocation,
  SPLIT_BANNER_ID,
  SPLIT_ROOT_ID,
  type SplitControlsController,
  type SplitDomElements,
  type SplitLayoutMode,
  type SplitLayoutState,
  type SplitSwipeController,
  SplitSyncManager,
  type SplitSyncMode,
  type SplitViewStatus,
  saveStoredLayoutMode,
  saveStoredSplitPosition,
  saveStoredSyncMode,
  unmountSplitNoticeBanner,
  updateSplitButtonState,
} from '@/lib/go_to_split_view/index'
import { notifyNmapsMapResize } from '@/lib/nmaps_map_resize_notify'
import { removeSettingsPopupFromDom } from '@/lib/settings_popup_notify'

export * from '@/lib/go_to_split_view/index'

let status: SplitViewStatus = 'closed'
let layoutState: SplitLayoutState | null = null
let domElements: SplitDomElements | null = null
let syncManager: SplitSyncManager | null = null
let swipeController: SplitSwipeController | null = null
let controlsController: SplitControlsController | null = null

/** Даёт браузеру применить layout, затем просит ymaps пересчитать тайлы с явным указанием координат. */
const scheduleNmapsMapResize = (location?: MapLocation): void => {
  notifyNmapsMapResize(location)
  requestAnimationFrame(() => {
    notifyNmapsMapResize(location)
  })
}

const cleanupDomAndSync = (): void => {
  swipeController?.dispose()
  swipeController = null
  controlsController?.dispose()
  controlsController = null
  syncManager?.dispose()
  syncManager = null

  // Удаляем баннер и инстанс splitRoot
  unmountSplitNoticeBanner()
  getOwnedElementById(SPLIT_BANNER_ID)?.remove()
  domElements?.splitRoot.remove()
  getOwnedElementById(SPLIT_ROOT_ID)?.remove()
  document.querySelectorAll('.yamapper-split').forEach((el) => {
    el.remove()
  })
  document.querySelectorAll(`.${LEFT_CURSOR_OVERLAY_CLASS}`).forEach((el) => {
    el.remove()
  })
  document.querySelectorAll(`.${RIGHT_CURSOR_OVERLAY_CLASS}`).forEach((el) => {
    el.remove()
  })
  domElements = null

  clearSplitLayout(layoutState)
  layoutState = null
}

const handleSplitSyncModeChange = (mode: SplitSyncMode): void => {
  syncManager?.setSyncMode(mode)
  controlsController?.setSyncMode(mode)
  void saveStoredSyncMode(mode)
}

const handleSplitLayoutChange = (layout: SplitLayoutMode): void => {
  if (status !== 'open') return
  applySplitLayoutMode(layoutState, layout)
  controlsController?.setLayout(layout)
  void saveStoredLayoutMode(layout)
  const location = syncManager?.getNmapsLocation() ?? readNmapsLocation() ?? undefined
  scheduleNmapsMapResize(location)
}

const mountSplitView = async (): Promise<boolean> => {
  if (status !== 'closed') return false
  status = 'opening'

  const location = readNmapsLocation()
  if (!location) {
    status = 'closed'
    return false
  }

  try {
    const [savedSettings, preferences] = await Promise.all([
      getStoredNakarteViewSettings(),
      getStoredSplitViewPreferences(),
    ])
    if (status !== 'opening') return false

    // Попап настроек закрывается: split view занимает правую половину экрана,
    // и попап поверх неё — это два конкурирующих слоя.
    removeSettingsPopupFromDom()

    layoutState = applySplitLayout(preferences.layout)
    applySplitPosition(preferences.splitPosition)
    domElements = mountSplitDomElements(buildNakarteUrl(location, savedSettings), () => {
      syncManager?.postInitialLocation()
    })

    syncManager = new SplitSyncManager(domElements, location, preferences.syncMode)
    syncManager.initListeners()

    swipeController = attachSplitSwipeController(
      domElements.handle,
      preferences.splitPosition,
      (position) => {
        void saveStoredSplitPosition(position)
      },
    )

    controlsController = mountSplitControls({
      root: domElements.splitRoot,
      iframe: domElements.iframe,
      initialSyncMode: preferences.syncMode,
      initialLayout: preferences.layout,
      initialLocation: location,
      onSyncModeChange: handleSplitSyncModeChange,
      onLayoutChange: handleSplitLayoutChange,
    })
    syncManager.setLocationListener((nextLocation) => {
      controlsController?.updateLocation(nextLocation)
    })

    // Показываем сообщение по центру хедера Народной карты
    mountSplitNoticeBanner(
      'Корректно работает с зумом от 0 до 18 (ограничение Nakarte)',
      location.zoom,
      preferences.syncMode === 'full',
    )

    // Передаем точные координаты для пересчета тайлов и фиксации центра без сдвига
    scheduleNmapsMapResize(location)
    requestAnimationFrame(() => {
      syncManager?.hideCursorMarkers()
    })

    status = 'open'
    updateSplitButtonState(true)
    return true
  } catch (error: unknown) {
    console.warn('[yamapper] mountSplitView failed, rolling back:', error)
    cleanupDomAndSync()
    status = 'closed'
    updateSplitButtonState(false)
    return false
  }
}

export const getSplitViewStatus = (): SplitViewStatus => status

export const isSplitViewOpen = (): boolean => status === 'open' || status === 'opening'

export const teardownSplitView = (): void => {
  if (status === 'closed' || status === 'closing') return
  status = 'closing'

  const lastLocation = syncManager?.getNmapsLocation() ?? readNmapsLocation() ?? undefined

  try {
    cleanupDomAndSync()
    // При закрытии также передаем точные координаты, восстанавливая 100vw без серых тайлов
    scheduleNmapsMapResize(lastLocation)
  } finally {
    status = 'closed'
    updateSplitButtonState(false)
  }
}

export const toggleSplitView = async (): Promise<boolean> => {
  if (status === 'opening' || status === 'closing') {
    // Защита от дребезга и параллельных вызовов
    return false
  }

  if (status === 'open') {
    teardownSplitView()
    return true
  }

  return mountSplitView()
}
