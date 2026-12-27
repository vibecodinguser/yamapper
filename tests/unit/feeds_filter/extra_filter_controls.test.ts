// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createDefaultFeedFilterState,
  type FeedExtraFilters,
  type FeedFilterState,
} from '@/lib/feeds_filter/core'
import {
  AUTHOR_FILTER_SELECT_ID,
  CATEGORY_FILTER_SELECT_ID,
  createExtraFiltersController,
  EXTRA_FILTERS_ROOT_ID,
  SEARCH_INPUT_ID,
} from '@/lib/feeds_filter/extra_filter_controls'
import { type FeedFilterPreset, makeFeedFilterPreset } from '@/lib/feeds_filter/presets'
import { createTranslator } from '@/lib/i18n'

const state = (patch: Partial<FeedFilterState> = {}): FeedFilterState => ({
  ...createDefaultFeedFilterState(),
  ...patch,
})

const facets = {
  authors: [
    { key: 'id:u1', label: 'Иван', count: 2 },
    { key: 'id:u2', label: 'Мария', count: 1 },
    { key: 'unknown', label: '', count: 1 },
  ],
  categories: [
    { key: 'road', label: 'Дороги', count: 2 },
    { key: 'unknown', label: '', count: 2 },
  ],
}

const setup = (initial: FeedFilterState = state(), presets: FeedFilterPreset[] = []) => {
  const onChangeExtra = vi.fn<(patch: Partial<FeedExtraFilters>) => void>()
  const onReset = vi.fn()
  const onApplyPreset = vi.fn<(preset: FeedFilterPreset) => void>()
  const savePresets = vi.fn(async () => {})
  const loadPresets = vi.fn(async () => presets)
  let current = initial
  const controller = createExtraFiltersController({
    getTranslator: () => createTranslator('ru'),
    getCurrentState: () => current,
    onChangeExtra,
    onReset,
    onApplyPreset,
    loadPresets,
    savePresets,
  })
  document.body.appendChild(controller.element)
  return {
    controller,
    onChangeExtra,
    onReset,
    onApplyPreset,
    savePresets,
    loadPresets,
    setCurrent: (next: FeedFilterState) => {
      current = next
    },
  }
}

const flush = async (): Promise<void> => {
  await Promise.resolve()
  await Promise.resolve()
}

describe('extra_filter_controls: панель дополнительных фильтров', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('рисует селекты автора и категории, поиск, «только не мои» и пресеты', () => {
    const { controller } = setup()
    const root = controller.element

    expect(root.id).toBe(EXTRA_FILTERS_ROOT_ID)
    expect(root.querySelector(`#${AUTHOR_FILTER_SELECT_ID}`)).not.toBeNull()
    expect(root.querySelector(`#${CATEGORY_FILTER_SELECT_ID}`)).not.toBeNull()
    expect(root.querySelector(`#${SEARCH_INPUT_ID}`)).not.toBeNull()
    expect(root.textContent).toContain('Только не мои')
    expect(root.textContent).toContain('Пресеты')

    controller.teardown()
    expect(document.getElementById(EXTRA_FILTERS_ROOT_ID)).toBeNull()
  })

  it('показывает счётчики и подписи авторов, включая «Без автора»', () => {
    const { controller } = setup()
    controller.updateFacets(facets)

    const authorHost = document.getElementById(AUTHOR_FILTER_SELECT_ID)
    expect(authorHost?.textContent).toContain('Все авторы')
    expect(authorHost?.textContent).toContain('4')

    const button = authorHost?.querySelector<HTMLButtonElement>('button')
    button?.click()
    const popup = document.getElementById(`${AUTHOR_FILTER_SELECT_ID}-popup`)
    expect(popup).not.toBeNull()
    expect(popup?.querySelector('[data-author-key="id:u1"]')?.textContent).toContain('Иван')
    expect(popup?.querySelector('[data-author-key="id:u1"]')?.textContent).toContain('2')
    expect(popup?.querySelector('[data-author-key="unknown"]')?.textContent).toContain('Без автора')

    controller.teardown()
  })

  it('выбирает автора и категорию и передаёт ключи наверх', () => {
    const { controller, onChangeExtra } = setup()
    controller.updateFacets(facets)

    document.getElementById(AUTHOR_FILTER_SELECT_ID)?.querySelector('button')?.click()
    document
      .querySelector<HTMLElement>('[data-author-key="id:u2"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onChangeExtra).toHaveBeenCalledWith({ author: 'id:u2' })

    document.getElementById(CATEGORY_FILTER_SELECT_ID)?.querySelector('button')?.click()
    document
      .querySelector<HTMLElement>('[data-category-key="unknown"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onChangeExtra).toHaveBeenCalledWith({ category: 'unknown' })

    controller.teardown()
  })

  it('передаёт текст поиска и очищает его по Escape', () => {
    const { controller, onChangeExtra } = setup()
    const input = document.getElementById(SEARCH_INPUT_ID) as HTMLInputElement

    input.value = 'Ленина'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(onChangeExtra).toHaveBeenCalledWith({ query: 'Ленина' })

    onChangeExtra.mockClear()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(input.value).toBe('')
    expect(onChangeExtra).toHaveBeenCalledWith({ query: '' })

    controller.teardown()
  })

  it('переключает «только не мои» и отражает состояние кнопки', () => {
    const { controller, onChangeExtra, setCurrent } = setup()
    const button = Array.from(controller.element.querySelectorAll('button')).find(
      (item) => item.textContent === 'Только не мои',
    )
    expect(button?.getAttribute('aria-pressed')).toBe('false')

    button?.click()
    expect(onChangeExtra).toHaveBeenCalledWith({ onlyNotMine: true })

    setCurrent(state({ onlyNotMine: true }))
    controller.setState(state({ onlyNotMine: true }))
    expect(button?.getAttribute('aria-pressed')).toBe('true')
    expect(button?.classList.contains('nmap-feeds-filter-btn_active')).toBe(true)

    controller.teardown()
  })

  it('показывает индикатор и кнопку сброса только при активном фильтре', () => {
    const { controller, onReset } = setup()
    const root = controller.element
    const resetButton = root.querySelector<HTMLButtonElement>('.nmap-feeds-reset-btn')
    const indicator = root.querySelector<HTMLElement>('.nmap-feeds-active-indicator')

    expect(resetButton?.style.display).toBe('none')
    expect(indicator?.style.display).toBe('none')

    controller.setActiveState({ active: true, visible: 3, total: 8 })
    expect(resetButton?.style.display).toBe('')
    expect(indicator?.hidden).toBe(false)
    expect(indicator?.textContent).toBe('Фильтр активен: 3 из 8')

    resetButton?.click()
    expect(onReset).toHaveBeenCalledTimes(1)

    controller.setActiveState({ active: false, visible: 8, total: 8 })
    expect(resetButton?.style.display).toBe('none')
    expect(indicator?.style.display).toBe('none')

    controller.teardown()
  })

  it('подгружает пресеты, применяет, сохраняет и удаляет их', async () => {
    const existing = makeFeedFilterPreset('Старый', state({ author: 'id:u1' }), {
      authorLabel: 'Иван',
    })
    const { controller, onApplyPreset, savePresets } = setup(state(), [existing])
    await flush()

    const presetsHost = document.getElementById('yamapper-feeds-presets-select')
    expect(presetsHost?.textContent).toContain('Пресеты')
    presetsHost?.querySelector('button')?.click()
    const popup = document.getElementById('yamapper-feeds-presets-select-popup')
    expect(popup?.querySelector('[data-preset-id]')?.textContent).toContain('Старый')

    popup
      ?.querySelector<HTMLButtonElement>('.nmap-feeds-preset-apply')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onApplyPreset).toHaveBeenCalledWith(expect.objectContaining({ name: 'Старый' }))

    // Сохраняем текущее состояние без имени — получает имя по умолчанию.
    presetsHost?.querySelector('button')?.click()
    popup
      ?.querySelector<HTMLButtonElement>('.nmap-feeds-preset-save-btn')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(savePresets).toHaveBeenCalled()
    const saved = savePresets.mock.calls.at(-1)?.[0] as unknown as FeedFilterPreset[]
    expect(saved).toHaveLength(2)
    expect(saved[1]?.name).toBe('Пресет 2')

    // Удаляем первый пресет.
    popup
      ?.querySelector<HTMLButtonElement>('.nmap-feeds-preset-delete')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const afterDelete = savePresets.mock.calls.at(-1)?.[0] as unknown as FeedFilterPreset[]
    expect(afterDelete).toHaveLength(1)
    expect(afterDelete[0]?.name).toBe('Пресет 2')

    controller.teardown()
  })

  it('сохраняет название пресета из поля ввода', async () => {
    const { controller, savePresets } = setup()
    await flush()

    const presetsHost = document.getElementById('yamapper-feeds-presets-select')
    presetsHost?.querySelector('button')?.click()
    const popup = document.getElementById('yamapper-feeds-presets-select-popup')
    const nameInput = popup?.querySelector<HTMLInputElement>('.nmap-feeds-preset-name-input')
    if (nameInput) nameInput.value = 'Мой набор'
    popup
      ?.querySelector<HTMLButtonElement>('.nmap-feeds-preset-save-btn')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    const saved = savePresets.mock.calls.at(-1)?.[0] as unknown as FeedFilterPreset[]
    expect(saved[0]?.name).toBe('Мой набор')

    controller.teardown()
  })

  it('показывает подпись выбранного автора из пресета до загрузки карточек', () => {
    const { controller } = setup(state({ author: 'id:u1' }))
    controller.setState(state({ author: 'id:u1' }), { authorLabel: 'Иван из пресета' })

    const authorHost = document.getElementById(AUTHOR_FILTER_SELECT_ID)
    expect(authorHost?.textContent).toContain('Иван из пресета')
    expect(authorHost?.classList.contains('nmap-feeds-extra-select_active')).toBe(true)

    controller.teardown()
  })
})
