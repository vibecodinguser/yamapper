// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { mountSplitControls } from '@/lib/go_to_split_view/controls'
import { SPLIT_CONTROLS_ID } from '@/lib/go_to_split_view/core'
import { mountSplitDomElements } from '@/lib/go_to_split_view/dom'
import {
  NAKARTE_SPLIT_VIEW_SETTINGS_STORAGE_KEY,
  saveNakarteViewSettings,
} from '@/lib/go_to_split_view/nakarte_settings'
import { NAKARTE_PRESETS_STORAGE_KEY } from '@/lib/go_to_split_view/preferences'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'

const flush = async (): Promise<void> => {
  await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await Promise.resolve()
}

describe('панель управления раздельным видом', () => {
  beforeEach(async () => {
    document.body.innerHTML = ''
    document.documentElement.className = ''
    document.documentElement.lang = 'ru'
    await resetBrowserMocks()
    vi.restoreAllMocks()
  })

  it('показывает режимы, пресеты и ссылки по текущему центру', async () => {
    const dom = mountSplitDomElements('https://nakarte.me')
    const controls = mountSplitControls({
      root: dom.splitRoot,
      iframe: dom.iframe,
      initialSyncMode: 'full',
      initialLayout: 'split',
      initialLocation: { longitude: 37.61, latitude: 55.75, zoom: 16 },
      onSyncModeChange: vi.fn(),
      onLayoutChange: vi.fn(),
    })
    await flush()

    const panel = document.getElementById(SPLIT_CONTROLS_ID)
    expect(panel).not.toBeNull()
    expect(panel?.getAttribute('role')).toBe('region')

    const fullButton = panel?.querySelector<HTMLButtonElement>('[data-split-sync-mode="full"]')
    expect(fullButton?.getAttribute('aria-pressed')).toBe('true')

    const select = panel?.querySelector<HTMLSelectElement>('[data-split-preset-select]')
    const values = Array.from(select?.options ?? []).map((option) => option.value)
    expect(values).toContain('builtin-satellite')
    expect(values).toContain('builtin-map')

    const nspd = panel?.querySelector<HTMLAnchorElement>('[data-split-link="nspd"]')
    const pkk = panel?.querySelector<HTMLAnchorElement>('[data-split-link="pkk"]')
    expect(nspd?.href).toContain('nspd.gov.ru')
    expect(pkk?.href).toContain('pkk.rosreestr.ru/#/search/16/55.75/37.61/11')
    expect(pkk?.target).toBe('_blank')
    expect(pkk?.rel).toBe('noopener noreferrer')

    controls.updateLocation({ longitude: 39.18, latitude: 44.97, zoom: 12 })
    expect(pkk?.href).toContain('/12/44.97/39.18/11')

    controls.dispose()
    expect(document.getElementById(SPLIT_CONTROLS_ID)).toBeNull()
  })

  it('переключает режим синхронизации и раскладку', async () => {
    const dom = mountSplitDomElements('https://nakarte.me')
    const onSyncModeChange = vi.fn()
    const onLayoutChange = vi.fn()
    const controls = mountSplitControls({
      root: dom.splitRoot,
      iframe: dom.iframe,
      initialSyncMode: 'full',
      initialLayout: 'split',
      initialLocation: null,
      onSyncModeChange,
      onLayoutChange,
    })
    await flush()

    const center = document.querySelector<HTMLButtonElement>('[data-split-sync-mode="center"]')
    center?.click()
    expect(onSyncModeChange).toHaveBeenCalledWith('center')
    controls.setSyncMode('center')
    expect(center?.getAttribute('aria-pressed')).toBe('true')
    expect(
      document.querySelector('[data-split-sync-mode="full"]')?.getAttribute('aria-pressed'),
    ).toBe('false')

    const layout = document.querySelector<HTMLButtonElement>('[data-split-action="toggle-layout"]')
    layout?.click()
    expect(onLayoutChange).toHaveBeenCalledWith('overlay')
    controls.setLayout('overlay')
    expect(layout?.getAttribute('aria-pressed')).toBe('true')

    controls.dispose()
  })

  it('применяет встроенный пресет без перезагрузки iframe', async () => {
    const dom = mountSplitDomElements('https://nakarte.me')
    const postMessageSpy = vi.spyOn(dom.iframe.contentWindow!, 'postMessage')
    const controls = mountSplitControls({
      root: dom.splitRoot,
      iframe: dom.iframe,
      initialSyncMode: 'full',
      initialLayout: 'split',
      initialLocation: null,
      onSyncModeChange: vi.fn(),
      onLayoutChange: vi.fn(),
    })
    await flush()

    const select = document.querySelector<HTMLSelectElement>('[data-split-preset-select]')
    if (select) {
      select.value = 'builtin-map'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    }
    await flush()

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'apply_settings', settings: 'l=Y' }),
      expect.any(String),
    )
    const stored = await browser.storage.local.get(NAKARTE_SPLIT_VIEW_SETTINGS_STORAGE_KEY)
    expect(stored[NAKARTE_SPLIT_VIEW_SETTINGS_STORAGE_KEY]).toBe('l=Y')

    controls.dispose()
  })

  it('следует за языком редактора без перезагрузки', async () => {
    document.documentElement.lang = 'ru'
    const dom = mountSplitDomElements('https://nakarte.me')
    const controls = mountSplitControls({
      root: dom.splitRoot,
      iframe: dom.iframe,
      initialSyncMode: 'full',
      initialLayout: 'split',
      initialLocation: null,
      onSyncModeChange: vi.fn(),
      onLayoutChange: vi.fn(),
    })
    await flush()
    expect(document.querySelector('[data-split-sync-mode="full"]')?.textContent).toBe('Полная')

    document.documentElement.lang = 'en'
    await flush()

    expect(document.querySelector('[data-split-sync-mode="full"]')?.textContent).toBe('Full')
    expect(document.querySelector('[data-split-link="nspd"]')?.textContent).toBe('NSPD')
    expect(dom.handle.getAttribute('aria-label')).toBe('Swipe divider')

    controls.dispose()
    document.documentElement.lang = 'ru'
  })

  it('сохраняет текущие слои как пресет и удаляет пользовательский пресет', async () => {
    await saveNakarteViewSettings('#m=10/55/37&l=Otm/Y')
    const dom = mountSplitDomElements('https://nakarte.me')
    const controls = mountSplitControls({
      root: dom.splitRoot,
      iframe: dom.iframe,
      initialSyncMode: 'full',
      initialLayout: 'split',
      initialLocation: null,
      onSyncModeChange: vi.fn(),
      onLayoutChange: vi.fn(),
    })
    await flush()

    document.querySelector<HTMLButtonElement>('[data-split-action="save-preset"]')?.click()
    await flush()

    const stored = await browser.storage.local.get(NAKARTE_PRESETS_STORAGE_KEY)
    const presets = stored[NAKARTE_PRESETS_STORAGE_KEY] as Array<{
      id: string
      name: string
      settings: string
    }>
    expect(presets).toHaveLength(1)
    expect(presets[0]?.name).toBe('Набор 1')
    expect(presets[0]?.settings).toBe('l=Otm/Y')

    const deleteButton = document.querySelector<HTMLButtonElement>(
      '[data-split-action="delete-preset"]',
    )
    expect(deleteButton?.disabled).toBe(false)
    deleteButton?.click()
    await flush()

    const afterDelete = await browser.storage.local.get(NAKARTE_PRESETS_STORAGE_KEY)
    expect(afterDelete[NAKARTE_PRESETS_STORAGE_KEY]).toEqual([])
    expect(deleteButton?.disabled).toBe(true)

    controls.dispose()
  })
})
