/**
 * Панель управления раздельным видом: режим синхронизации, шторка
 * и пресеты слоёв Nakarte.
 */
import { browser } from 'wxt/browser'
import { getOwnedElementById } from '@/lib/go_to/ownership'
import {
  SPLIT_CONTROLS_CLASS,
  SPLIT_CONTROLS_ID,
  SPLIT_HANDLE_ID,
  type SplitLayoutMode,
  type SplitSyncMode,
} from '@/lib/go_to_split_view/core'
import {
  getStoredNakarteViewSettings,
  NAKARTE_SPLIT_VIEW_SETTINGS_STORAGE_KEY,
  saveNakarteViewSettings,
} from '@/lib/go_to_split_view/nakarte_settings'
import {
  createUserNakartePreset,
  findMatchingNakartePreset,
  getStoredActivePresetId,
  getStoredNakartePresets,
  NAKARTE_ACTIVE_PRESET_STORAGE_KEY,
  NAKARTE_PRESETS_STORAGE_KEY,
  type NakarteLayerPreset,
  saveStoredActivePresetId,
  saveStoredNakartePresets,
} from '@/lib/go_to_split_view/preferences'
import { syncNakartePresetsWithDisk } from '@/lib/go_to_split_view/presets_sync'
import { postSettingsToIframe } from '@/lib/go_to_split_view/split_bridge'
import {
  createTranslator,
  type MessageKey,
  observeNativeLocale,
  readNativeLocale,
  type TranslateFn,
} from '@/lib/i18n'

export type SplitControlsOptions = {
  root: HTMLElement
  iframe: HTMLIFrameElement
  initialSyncMode: SplitSyncMode
  initialLayout: SplitLayoutMode
  onSyncModeChange: (mode: SplitSyncMode) => void
  onLayoutChange: (layout: SplitLayoutMode) => void
}

export type SplitControlsController = {
  setSyncMode: (mode: SplitSyncMode) => void
  setLayout: (layout: SplitLayoutMode) => void
  dispose: () => void
}

const BUILTIN_PRESET_LABEL_KEYS: Record<string, MessageKey> = {
  'builtin-satellite': 'splitView.presetSatellite',
  'builtin-map': 'splitView.presetMap',
  'builtin-osm': 'splitView.presetOsm',
}

const getPresetLabel = (preset: NakarteLayerPreset, t: TranslateFn): string => {
  const key = preset.builtIn ? BUILTIN_PRESET_LABEL_KEYS[preset.id] : undefined
  return key ? t(key) : preset.name
}

const MODE_LABEL_KEYS: Record<SplitSyncMode, MessageKey> = {
  full: 'splitView.syncFull',
  center: 'splitView.syncCenter',
  independent: 'splitView.syncIndependent',
}

const createButton = (className: string, text: string, label?: string): HTMLButtonElement => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  button.textContent = text
  if (label) button.setAttribute('aria-label', label)
  return button
}

export const mountSplitControls = (options: SplitControlsOptions): SplitControlsController => {
  let t = createTranslator(readNativeLocale())
  const { root, iframe } = options

  const panel = document.createElement('div')
  panel.id = SPLIT_CONTROLS_ID
  panel.className = SPLIT_CONTROLS_CLASS
  panel.setAttribute('role', 'region')
  panel.setAttribute('aria-label', t('splitView.controls'))

  const modeRow = document.createElement('div')
  modeRow.className = 'yamapper-split__controls-row'
  const modeGroup = document.createElement('div')
  modeGroup.className = 'yamapper-split__mode-group'
  modeGroup.setAttribute('role', 'group')
  modeGroup.setAttribute('aria-label', t('splitView.syncMode'))

  const modeButtons = new Map<SplitSyncMode, HTMLButtonElement>()
  const modeEntries: SplitSyncMode[] = ['full', 'center', 'independent']
  for (const mode of modeEntries) {
    const button = createButton('yamapper-split__control-btn', t(MODE_LABEL_KEYS[mode]))
    button.dataset.splitSyncMode = mode
    button.setAttribute('aria-pressed', String(mode === options.initialSyncMode))
    button.addEventListener('click', () => {
      options.onSyncModeChange(mode)
    })
    modeButtons.set(mode, button)
    modeGroup.appendChild(button)
  }

  const layoutButton = createButton('yamapper-split__control-btn', t('splitView.swipe'))
  layoutButton.dataset.splitAction = 'toggle-layout'
  layoutButton.setAttribute('aria-pressed', String(options.initialLayout === 'overlay'))
  layoutButton.addEventListener('click', () => {
    const next: SplitLayoutMode =
      layoutButton.getAttribute('aria-pressed') === 'true' ? 'split' : 'overlay'
    options.onLayoutChange(next)
  })
  modeRow.appendChild(modeGroup)
  modeRow.appendChild(layoutButton)

  const presetRow = document.createElement('div')
  presetRow.className = 'yamapper-split__controls-row'
  const presetSelect = document.createElement('select')
  presetSelect.className = 'yamapper-split__select'
  presetSelect.dataset.splitPresetSelect = 'true'
  presetSelect.setAttribute('aria-label', t('splitView.presets'))
  presetSelect.addEventListener('change', () => {
    const presetId = presetSelect.value
    if (presetId) void applyPreset(presetId)
  })
  const presetSelectWrap = document.createElement('span')
  presetSelectWrap.className = 'yamapper-split__select-wrap'
  presetSelectWrap.appendChild(presetSelect)

  const savePresetButton = createButton('yamapper-split__control-btn', t('splitView.savePreset'))
  savePresetButton.dataset.splitAction = 'save-preset'
  savePresetButton.addEventListener('click', () => {
    void saveCurrentPreset()
  })

  const deletePresetButton = createButton(
    'yamapper-split__control-btn',
    t('splitView.deletePreset'),
  )
  deletePresetButton.dataset.splitAction = 'delete-preset'
  deletePresetButton.disabled = true
  deletePresetButton.addEventListener('click', () => {
    void deleteActivePreset()
  })

  presetRow.appendChild(presetSelectWrap)
  presetRow.appendChild(savePresetButton)
  presetRow.appendChild(deletePresetButton)

  panel.appendChild(modeRow)
  panel.appendChild(presetRow)
  root.appendChild(panel)

  let presets: NakarteLayerPreset[] = []
  let activePresetId = ''
  let refreshGeneration = 0

  const renderPresetOptions = (): void => {
    presetSelect.replaceChildren()
    const currentOption = document.createElement('option')
    currentOption.value = ''
    currentOption.textContent = t('splitView.currentLayers')
    presetSelect.appendChild(currentOption)

    for (const preset of presets) {
      const option = document.createElement('option')
      option.value = preset.id
      option.textContent = getPresetLabel(preset, t)
      presetSelect.appendChild(option)
    }

    presetSelect.value = presets.some((preset) => preset.id === activePresetId)
      ? activePresetId
      : ''
    const active = presets.find((preset) => preset.id === activePresetId)
    deletePresetButton.disabled = !active || Boolean(active.builtIn)
  }

  const refreshPresets = async (): Promise<void> => {
    const generation = ++refreshGeneration
    const [nextPresets, settings, storedActiveId] = await Promise.all([
      getStoredNakartePresets(),
      getStoredNakarteViewSettings(),
      getStoredActivePresetId(),
    ])
    // Пока читали хранилище, пользователь мог сохранить или удалить пресет:
    // устаревший снимок не должен вернуть его в список на панели.
    if (generation !== refreshGeneration) return
    presets = nextPresets
    const storedActive = presets.find((preset) => preset.id === storedActiveId)
    const matched =
      (storedActive && findMatchingNakartePreset([storedActive], settings)) ||
      findMatchingNakartePreset(presets, settings)
    activePresetId = matched?.id ?? ''
    renderPresetOptions()
  }

  const syncPresetsWithDisk = async (): Promise<void> => {
    await syncNakartePresetsWithDisk()
    await refreshPresets()
  }

  const applyPreset = async (presetId: string): Promise<void> => {
    const preset = presets.find((item) => item.id === presetId)
    if (!preset) return
    refreshGeneration += 1
    activePresetId = preset.id
    await saveStoredActivePresetId(preset.id)
    await saveNakarteViewSettings(preset.settings)
    postSettingsToIframe(iframe, preset.settings)
    renderPresetOptions()
  }

  const saveCurrentPreset = async (): Promise<void> => {
    const settings = await getStoredNakarteViewSettings()
    if (!settings) return
    let n = presets.filter((preset) => !preset.builtIn).length + 1
    while (
      presets.some((preset) => !preset.builtIn && preset.name === t('splitView.presetName', { n }))
    ) {
      n += 1
    }
    const preset = createUserNakartePreset(presets, t('splitView.presetName', { n }), settings)
    if (!preset) return
    refreshGeneration += 1
    presets = [...presets, preset]
    activePresetId = preset.id
    await saveStoredNakartePresets(presets)
    await saveStoredActivePresetId(preset.id)
    renderPresetOptions()
    void syncPresetsWithDisk()
  }

  const deleteActivePreset = async (): Promise<void> => {
    const preset = presets.find((item) => item.id === activePresetId)
    if (!preset || preset.builtIn) return
    refreshGeneration += 1
    presets = presets.filter((item) => item.id !== preset.id)
    activePresetId = ''
    await saveStoredNakartePresets(presets)
    await saveStoredActivePresetId('')
    renderPresetOptions()
    void syncPresetsWithDisk()
  }

  const handleStorageChange = (
    changes: Record<string, { newValue?: unknown }>,
    area: string,
  ): void => {
    if (area !== 'local') return
    if (
      NAKARTE_SPLIT_VIEW_SETTINGS_STORAGE_KEY in changes ||
      NAKARTE_PRESETS_STORAGE_KEY in changes ||
      NAKARTE_ACTIVE_PRESET_STORAGE_KEY in changes
    ) {
      void refreshPresets()
    }
  }
  browser.storage.onChanged.addListener(handleStorageChange)

  const setSyncMode = (mode: SplitSyncMode): void => {
    for (const [buttonMode, button] of modeButtons) {
      button.setAttribute('aria-pressed', String(buttonMode === mode))
    }
  }

  const setLayout = (layout: SplitLayoutMode): void => {
    layoutButton.setAttribute('aria-pressed', String(layout === 'overlay'))
  }

  const renderLabels = (): void => {
    panel.setAttribute('aria-label', t('splitView.controls'))
    modeGroup.setAttribute('aria-label', t('splitView.syncMode'))
    for (const [mode, button] of modeButtons) {
      button.textContent = t(MODE_LABEL_KEYS[mode])
    }
    layoutButton.textContent = t('splitView.swipe')
    presetSelect.setAttribute('aria-label', t('splitView.presets'))
    savePresetButton.textContent = t('splitView.savePreset')
    deletePresetButton.textContent = t('splitView.deletePreset')
    getOwnedElementById(SPLIT_HANDLE_ID)?.setAttribute('aria-label', t('splitView.swipeHandle'))
  }

  const stopLocaleObserver = observeNativeLocale(() => {
    t = createTranslator(readNativeLocale())
    renderLabels()
    renderPresetOptions()
  })

  void refreshPresets()
  void syncPresetsWithDisk()

  return {
    setSyncMode,
    setLayout,
    dispose: () => {
      stopLocaleObserver()
      browser.storage.onChanged.removeListener(handleStorageChange)
      panel.remove()
    },
  }
}
