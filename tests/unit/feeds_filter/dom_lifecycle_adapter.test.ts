// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FEED_HIDDEN_CLASS } from '@/lib/feeds_filter/constants'
import { FeedFilterDomAdapter } from '@/lib/feeds_filter/dom_lifecycle_adapter'
import { resetBrowserMocks } from '../../setup/browser_mock'

const buildFeedDom = (): HTMLElement => {
  const container = document.createElement('div')
  container.className = 'nk-user-feeds-view'

  const header = document.createElement('div')
  header.className = 'nk-user-feeds-view__header'
  const targetSelect = document.createElement('div')
  targetSelect.className = 'nk-select'
  const button = document.createElement('button')
  button.textContent = 'Правки'
  targetSelect.appendChild(button)
  header.appendChild(targetSelect)
  container.appendChild(header)

  const publishedCard = document.createElement('div')
  publishedCard.className = 'nk-event-view'
  publishedCard.innerHTML = `
    <span class="nk-date-time nk-event-view__date">1 час назад</span>
    <span class="nk-event-view__badge">Опубликована</span>
  `
  container.appendChild(publishedCard)

  const pendingCard = document.createElement('div')
  pendingCard.className = 'nk-event-view'
  pendingCard.innerHTML = `
    <span class="nk-date-time nk-event-view__date">2 часа назад</span>
    <span class="nk-event-view__badge">На рассмотрении</span>
  `
  container.appendChild(pendingCard)

  document.body.appendChild(container)
  return container
}

const findPeriodButton = (adapter: FeedFilterDomAdapter, label: string): HTMLButtonElement => {
  const buttons = adapter
    .getDropdownController()
    ?.popupElement.querySelectorAll<HTMLButtonElement>('.nmap-feeds-period-btn')
  const button = Array.from(buttons ?? []).find((item) => item.textContent === label)
  if (!button) throw new Error(`Не найдена кнопка периода «${label}»`)
  return button
}

const findStatusItem = (adapter: FeedFilterDomAdapter, status: string): HTMLElement => {
  const item = adapter
    .getDropdownController()
    ?.popupElement.querySelector<HTMLElement>(`[data-status="${status}"]`)
  if (!item) throw new Error(`Не найден пункт статуса «${status}»`)
  return item
}

describe('FeedFilterDomAdapter', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('применяет фильтр статуса сразу, не дожидаясь конца подгрузки', async () => {
    const container = buildFeedDom()
    const adapter = new FeedFilterDomAdapter()

    adapter.attachFilterToContainer(container, true)

    findPeriodButton(adapter, '3 дн.').click()
    expect(adapter.isFeedLoadingNow()).toBe(true)

    findStatusItem(adapter, 'published').click()

    // Лента реагирует сразу, подгрузка при этом продолжается.
    const [publishedCard, pendingCard] = Array.from(
      container.querySelectorAll<HTMLElement>('.nk-event-view'),
    )
    expect(publishedCard?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(pendingCard?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(adapter.isFeedLoadingNow()).toBe(true)

    await vi.advanceTimersByTimeAsync(12_000)

    expect(adapter.isFeedLoadingNow()).toBe(false)
    expect(pendingCard?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)

    adapter.removeFilterDropdown()
  })

  it('раскрывает скрытые карточки, когда из-за фильтра нечего прокручивать', async () => {
    const container = buildFeedDom()
    const adapter = new FeedFilterDomAdapter()

    adapter.attachFilterToContainer(container, true)

    // Прячем обе карточки: лента схлопывается, прокручивать нечего.
    findStatusItem(adapter, 'red').click()
    const cards = Array.from(container.querySelectorAll<HTMLElement>('.nk-event-view'))
    expect(cards.every((card) => card.classList.contains(FEED_HIDDEN_CLASS))).toBe(true)

    const hiddenDuringScroll: boolean[] = []
    const originalScrollIntoView = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function scrollIntoViewMock(this: Element) {
      const card = this.closest('.nk-event-view')
      if (card) {
        hiddenDuringScroll.push(card.classList.contains(FEED_HIDDEN_CLASS))
      }
    }

    try {
      findPeriodButton(adapter, '3 дн.').click()
      await vi.advanceTimersByTimeAsync(12_000)
    } finally {
      Element.prototype.scrollIntoView = originalScrollIntoView
    }

    // На момент прокрутки карточки были раскрыты, а после загрузки фильтр вернулся.
    expect(hiddenDuringScroll.some((isHidden) => isHidden === false)).toBe(true)
    expect(cards.every((card) => card.classList.contains(FEED_HIDDEN_CLASS))).toBe(true)

    adapter.removeFilterDropdown()
  })

  it('не снимает фильтр, пока идёт подгрузка и DOM ленты временно не готов', async () => {
    const container = buildFeedDom()
    const adapter = new FeedFilterDomAdapter()

    adapter.attachFilterToContainer(container, true)
    findPeriodButton(adapter, '3 дн.').click()
    expect(adapter.isFeedLoadingNow()).toBe(true)

    // Режим переключился на «Все»: контейнер формально не готов.
    const targetButton = container.querySelector('button')
    if (targetButton) targetButton.textContent = 'Все'
    adapter.checkAndAttach(true)

    expect(adapter.getDropdownController()).not.toBeNull()
    expect(adapter.isFeedLoadingNow()).toBe(true)

    if (targetButton) targetButton.textContent = 'Правки'
    await vi.advanceTimersByTimeAsync(12_000)
    expect(adapter.isFeedLoadingNow()).toBe(false)

    adapter.removeFilterDropdown()
  })

  it('переносит фильтры в новую ленту, если старая осталась скрытой после Escape', () => {
    const adapter = new FeedFilterDomAdapter()

    const oldPanel = buildFeedDom()
    adapter.attachFilterToContainer(oldPanel, true)

    // Escape закрывает панель: сайт прячет старую ленту, но не удаляет её.
    oldPanel.style.display = 'none'

    // Повторное открытие создаёт новую ленту.
    const newPanel = buildFeedDom()
    adapter.checkAndAttach(true)

    const dropdown = document.getElementById('yamapper-feeds-filter-select')
    expect(dropdown).not.toBeNull()
    expect(dropdown?.style.display).toBe('')
    expect(dropdown?.closest('.nk-user-feeds-view')).toBe(newPanel)
    expect(adapter.getActiveContainer()).toBe(newPanel)

    adapter.removeFilterDropdown()
  })

  it('возвращает фильтры в ту же ленту после повторного открытия', () => {
    const adapter = new FeedFilterDomAdapter()
    const container = buildFeedDom()

    adapter.attachFilterToContainer(container, true)
    container.style.display = 'none'
    adapter.checkAndAttach(true)

    container.style.display = ''
    adapter.checkAndAttach(true)

    const dropdown = document.getElementById('yamapper-feeds-filter-select')
    expect(dropdown).not.toBeNull()
    expect(dropdown?.style.display).toBe('')
    expect(dropdown?.closest('.nk-user-feeds-view')).toBe(container)

    adapter.removeFilterDropdown()
  })

  it('сбрасывает фильтры после закрытия ленты переходом по ссылке и повторного открытия', () => {
    const adapter = new FeedFilterDomAdapter()
    const oldPanel = buildFeedDom()

    adapter.attachFilterToContainer(oldPanel, true)
    findStatusItem(adapter, 'published').click()
    const actionItem = adapter
      .getActionDropdownController()
      ?.popupElement.querySelector<HTMLElement>('[data-action="delete"]')
    actionItem?.click()

    // Переход по ссылке закрывает ленту, повторное открытие создаёт новую панель.
    oldPanel.style.display = 'none'
    const newPanel = buildFeedDom()
    adapter.checkAndAttach(true)

    const cards = Array.from(newPanel.querySelectorAll<HTMLElement>('.nk-event-view'))
    expect(cards.every((card) => card.classList.contains(FEED_HIDDEN_CLASS))).toBe(false)
    expect(findStatusItem(adapter, 'all').classList.contains('nk-menu-item_checked')).toBe(true)
    const actionAll = adapter
      .getActionDropdownController()
      ?.popupElement.querySelector<HTMLElement>('[data-action="all"]')
    expect(actionAll?.classList.contains('nk-menu-item_checked')).toBe(true)

    adapter.removeFilterDropdown()
  })

  it('сбрасывает фильтры при снятии и повторном монтировании дропдауна', () => {
    const adapter = new FeedFilterDomAdapter()
    const firstPanel = buildFeedDom()

    adapter.attachFilterToContainer(firstPanel, true)
    findStatusItem(adapter, 'published').click()
    const pendingCard = firstPanel.querySelectorAll<HTMLElement>('.nk-event-view')[1]
    expect(pendingCard?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)

    adapter.removeFilterDropdown()
    expect(pendingCard?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)

    const secondPanel = buildFeedDom()
    adapter.attachFilterToContainer(secondPanel, true)
    const cards = Array.from(secondPanel.querySelectorAll<HTMLElement>('.nk-event-view'))
    expect(cards.every((card) => card.classList.contains(FEED_HIDDEN_CLASS))).toBe(false)
    expect(findStatusItem(adapter, 'all').classList.contains('nk-menu-item_checked')).toBe(true)

    adapter.removeFilterDropdown()
  })
})

describe('FeedFilterDomAdapter: расширенные фильтры и пресеты', () => {
  const buildRichFeedDom = (): HTMLElement => {
    const container = document.createElement('div')
    container.className = 'nk-user-feeds-view'

    const header = document.createElement('div')
    header.className = 'nk-user-feeds-view__header'
    const targetSelect = document.createElement('div')
    targetSelect.className = 'nk-select'
    const button = document.createElement('button')
    button.textContent = 'Правки'
    targetSelect.appendChild(button)
    header.appendChild(targetSelect)
    container.appendChild(header)

    const filters = document.createElement('div')
    filters.className = 'nk-user-events-view__filters'
    container.appendChild(filters)

    const makeCard = (innerHTML: string, className = 'nk-event-view'): HTMLElement => {
      const card = document.createElement('div')
      card.className = className
      card.innerHTML = innerHTML
      return card
    }

    container.appendChild(
      makeCard(
        `
        <div class="nk-event-view__user">
          <a class="nk-user-link-view" href="https://n.maps.yandex.ru/users/u1">
            <span class="nk-user-name-view__name">Иван</span>
          </a>
        </div>
        <span data-category-id="rd"></span>
        <div class="nk-event-view__title">
          <a href="https://n.maps.yandex.ru/#!/objects/101">
            <span class="nk-geoobject-preview-opener-view" data-id="101">Ленина, 1</span>
          </a>
        </div>
        <div class="nk-badge nk-badge_color_green nk-event-view__badge">создан</div>
        `,
        'nk-event-view nk-icon_id_commit-approved',
      ),
    )
    container.appendChild(
      makeCard(
        `
        <div class="nk-event-view__user">
          <a class="nk-user-link-view" href="https://n.maps.yandex.ru/users/u2">
            <span class="nk-user-name-view__name">Мария</span>
          </a>
        </div>
        <div class="nk-event-view__title">
          <a href="https://n.maps.yandex.ru/#!/objects/202">
            <span class="nk-geoobject-preview-opener-view" data-id="202">Парк</span>
          </a>
        </div>
        <div class="nk-badge nk-badge_color_green nk-event-view__badge">изменён</div>
        `,
        'nk-event-view nk-icon_id_commit-pending',
      ),
    )
    container.appendChild(
      makeCard(
        `
        <span data-category-id="rd"></span>
        <div class="nk-event-view__title">
          <a href="https://n.maps.yandex.ru/#!/objects/303">
            <span class="nk-geoobject-preview-opener-view" data-id="303">Ленина, 3</span>
          </a>
        </div>
        <div class="nk-badge nk-badge_color_red nk-event-view__badge">удалён</div>
        `,
        'nk-event-view nk-icon_id_commit-approved',
      ),
    )

    document.body.appendChild(container)
    return container
  }

  const cardsOf = (container: HTMLElement): HTMLElement[] =>
    Array.from(container.querySelectorAll<HTMLElement>('.nk-event-view'))

  const flush = async (): Promise<void> => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  }

  beforeEach(() => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('монтирует панель дополнительных фильтров и фильтрует карточки по автору', () => {
    const container = buildRichFeedDom()
    const adapter = new FeedFilterDomAdapter()
    adapter.attachFilterToContainer(container, true)

    const filtersSection = container.querySelector('.nk-user-events-view__filters')
    const extraRoot = document.getElementById('yamapper-feeds-extra-filters')
    expect(extraRoot).not.toBeNull()
    expect(extraRoot?.parentElement).toBe(filtersSection)

    document
      .querySelector<HTMLButtonElement>('#yamapper-feeds-author-filter-select button')
      ?.click()
    document
      .querySelector<HTMLElement>('[data-author-key="id:u2"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    const [card1, card2, card3] = cardsOf(container)
    expect(card1?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(card2?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(card3?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)

    const indicator = extraRoot?.querySelector<HTMLElement>('.nmap-feeds-active-indicator')
    expect(indicator?.hidden).toBe(false)
    expect(indicator?.textContent).toBe('Фильтр активен: 1 из 3')
    const resetButton = extraRoot?.querySelector<HTMLButtonElement>('.nmap-feeds-reset-btn')
    expect(resetButton?.style.display).toBe('')

    resetButton?.click()
    expect(card1?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(card2?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(card3?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(indicator?.style.display).toBe('none')
    expect(resetButton?.style.display).toBe('none')
    expect(document.getElementById('yamapper-feeds-author-filter-select')?.textContent).toContain(
      'Все авторы',
    )

    adapter.removeFilterDropdown()
  })

  it('фильтрует по категории, поиску и «только не мои» через панель', () => {
    const userBar = document.createElement('div')
    userBar.className = 'nk-user-bar-view'
    userBar.innerHTML = `
      <a href="https://n.maps.yandex.ru/users/u1" class="nk-user-link-view">
        <span class="nk-user-name-view__name">Я</span>
      </a>
    `
    document.body.appendChild(userBar)

    const container = buildRichFeedDom()
    const adapter = new FeedFilterDomAdapter()
    adapter.attachFilterToContainer(container, true)

    const [card1, card2, card3] = cardsOf(container)

    document
      .querySelector<HTMLButtonElement>('#yamapper-feeds-category-filter-select button')
      ?.click()
    document
      .querySelector<HTMLElement>('[data-category-key="unknown"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(card1?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(card2?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(card3?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)

    // Сброс и поиск по названию.
    container.querySelector<HTMLButtonElement>('.nmap-feeds-reset-btn')?.click()
    const search = document.getElementById('yamapper-feeds-search-input') as HTMLInputElement
    search.value = 'ленина'
    search.dispatchEvent(new Event('input', { bubbles: true }))
    expect(card1?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(card2?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(card3?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)

    container.querySelector<HTMLButtonElement>('.nmap-feeds-reset-btn')?.click()
    const notMine = Array.from(
      container.querySelectorAll<HTMLButtonElement>('.nmap-feeds-filter-btn'),
    ).find((button) => button.textContent === 'Только не мои')
    notMine?.click()
    expect(card1?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(card2?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(card3?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)

    adapter.removeFilterDropdown()
  })

  it('сохраняет пресет в браузере и показывает его после перемонтирования', async () => {
    await resetBrowserMocks()
    const container = buildRichFeedDom()
    const adapter = new FeedFilterDomAdapter()
    adapter.attachFilterToContainer(container, true)
    await flush()

    document
      .querySelector<HTMLButtonElement>('#yamapper-feeds-author-filter-select button')
      ?.click()
    document
      .querySelector<HTMLElement>('[data-author-key="id:u1"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    document.querySelector<HTMLButtonElement>('#yamapper-feeds-presets-select button')?.click()
    const popup = document.getElementById('yamapper-feeds-presets-select-popup')
    const nameInput = popup?.querySelector<HTMLInputElement>('.nmap-feeds-preset-name-input')
    if (nameInput) nameInput.value = 'Правки Ивана'
    popup
      ?.querySelector<HTMLButtonElement>('.nmap-feeds-preset-save-btn')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flush()

    adapter.removeFilterDropdown()

    // Новая панель и новый адаптер читают пресет из браузерного хранилища.
    const secondContainer = buildRichFeedDom()
    const secondAdapter = new FeedFilterDomAdapter()
    secondAdapter.attachFilterToContainer(secondContainer, true)
    await flush()

    document.querySelector<HTMLButtonElement>('#yamapper-feeds-presets-select button')?.click()
    const presetRow = document.querySelector<HTMLElement>(
      '#yamapper-feeds-presets-select-popup [data-preset-name="Правки Ивана"]',
    )
    expect(presetRow).not.toBeNull()

    presetRow?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    const [card1, card2, card3] = cardsOf(secondContainer)
    expect(card1?.classList.contains(FEED_HIDDEN_CLASS)).toBe(false)
    expect(card2?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(card3?.classList.contains(FEED_HIDDEN_CLASS)).toBe(true)
    expect(document.getElementById('yamapper-feeds-author-filter-select')?.textContent).toContain(
      'Иван',
    )

    secondAdapter.removeFilterDropdown()
  })
})
