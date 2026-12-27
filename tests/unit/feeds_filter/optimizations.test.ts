// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  attachFeedFilterDomListeners,
  createActionFilterDropdownElement,
  createFilterDropdownElement,
  FEEDS_ACTION_FILTER_SELECT_ID,
  type FeedScrollPreparation,
  prepareFeedScroll,
  syncFilterDropdownHeight,
} from '@/lib/feeds_filter'
import {
  analyzeFeedMutations,
  hasRelevantFeedMutation,
} from '@/lib/feeds_filter/feed_mutation_scanner'
import { isFeedTriggerClick } from '@/lib/feeds_filter/lifecycle_config'

const createMutationRecord = (options: {
  type: MutationRecord['type']
  target: Node
  addedNodes?: Node[]
  removedNodes?: Node[]
}): MutationRecord =>
  ({
    type: options.type,
    target: options.target,
    addedNodes: options.addedNodes ?? [],
    removedNodes: options.removedNodes ?? [],
  }) as unknown as MutationRecord

describe('feeds_filter optimizations', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('фильтрация мутаций', () => {
    it('игнорирует собственные контролы и карточки внутри активной ленты', () => {
      const container = document.createElement('div')
      container.className = 'nk-user-feeds-view'
      const ownSelect = document.createElement('span')
      ownSelect.id = FEEDS_ACTION_FILTER_SELECT_ID
      const ownText = document.createTextNode('Все действия')
      ownSelect.appendChild(ownText)
      const card = document.createElement('div')
      card.className = 'nk-event-view'
      container.append(ownSelect, card)
      document.body.appendChild(container)

      const mutations = [
        createMutationRecord({
          type: 'childList',
          target: container,
          addedNodes: [ownSelect],
        }),
        createMutationRecord({
          type: 'characterData',
          target: ownText,
        }),
        createMutationRecord({
          type: 'childList',
          target: container,
          addedNodes: [card],
        }),
      ]

      expect(hasRelevantFeedMutation(mutations, container)).toBe(false)
    })

    it('замечает появление ленты вне активного контейнера', () => {
      const newFeed = document.createElement('div')
      newFeed.className = 'nk-user-feeds-view'
      document.body.appendChild(newFeed)

      const mutations = [
        createMutationRecord({
          type: 'childList',
          target: document.body,
          addedNodes: [newFeed],
        }),
      ]

      expect(hasRelevantFeedMutation(mutations)).toBe(true)
    })

    it('различает новые, изменённые и удалённые карточки, а также возврат селекта действий', () => {
      const container = document.createElement('div')
      const card = document.createElement('div')
      card.className = 'nk-event-view'
      const ownActionSelect = document.createElement('span')
      ownActionSelect.id = FEEDS_ACTION_FILTER_SELECT_ID
      container.appendChild(ownActionSelect)
      document.body.appendChild(container)

      const added = analyzeFeedMutations([
        createMutationRecord({
          type: 'childList',
          target: container,
          addedNodes: [card],
        }),
      ])
      expect(added.hasNewEventCards).toBe(true)

      const updated = analyzeFeedMutations([
        createMutationRecord({
          type: 'characterData',
          target: card,
        }),
      ])
      expect(updated.hasCardUpdates).toBe(true)

      const removed = analyzeFeedMutations([
        createMutationRecord({
          type: 'childList',
          target: container,
          removedNodes: [card],
        }),
      ])
      expect(removed.hasRemovedEventCards).toBe(true)

      const ownRemoved = analyzeFeedMutations([
        createMutationRecord({
          type: 'childList',
          target: container,
          removedNodes: [ownActionSelect],
        }),
      ])
      expect(ownRemoved.shouldCheckPlacement).toBe(true)
    })
  })

  describe('слушатели событий', () => {
    it('не считает клик по обычной кнопке или собственному контролу триггером ленты', () => {
      const plainButton = document.createElement('button')
      const ownButton = document.createElement('button')
      const ownSelect = document.createElement('span')
      ownSelect.id = FEEDS_ACTION_FILTER_SELECT_ID
      ownSelect.appendChild(ownButton)

      expect(isFeedTriggerClick(plainButton)).toBe(false)
      expect(isFeedTriggerClick(ownButton)).toBe(false)

      const trigger = document.createElement('button')
      trigger.setAttribute('data-name', 'feeds')
      expect(isFeedTriggerClick(trigger)).toBe(true)
    })

    it('отменяет прошлые таймеры ретраев при новом клике и не ретраит, если фильтр уже смонтирован', () => {
      vi.useFakeTimers()
      const checkAndAttachFilter = vi.fn()
      let isAttached = false
      const cleanup = attachFeedFilterDomListeners({
        isFeatureEnabled: () => true,
        checkAndAttachFilter,
        syncHeight: vi.fn(),
        isFilterAttached: () => isAttached,
      })

      const trigger = document.createElement('button')
      trigger.setAttribute('data-name', 'feeds')
      document.body.appendChild(trigger)

      try {
        trigger.click()
        vi.advanceTimersByTime(70)
        expect(checkAndAttachFilter).toHaveBeenCalledTimes(1)

        // Второй клик должен снять оставшиеся таймеры первого.
        trigger.click()
        vi.advanceTimersByTime(60)
        expect(checkAndAttachFilter).toHaveBeenCalledTimes(2)

        isAttached = true
        trigger.click()
        vi.advanceTimersByTime(5_000)
        expect(checkAndAttachFilter).toHaveBeenCalledTimes(2)
      } finally {
        cleanup()
        vi.useRealTimers()
      }
    })
  })

  describe('клавиатурная навигация и доступность меню', () => {
    it('открывает меню статусов с клавиатуры, двигает фокус стрелками и возвращает его по Escape', () => {
      const onFilterChange = vi.fn()
      const controller = createFilterDropdownElement(onFilterChange, 'all')
      document.body.appendChild(controller.element)
      const button = controller.element.querySelector('button') as HTMLButtonElement

      button.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      )

      const allItem = controller.popupElement.querySelector<HTMLElement>('[data-status="all"]')
      const publishedItem = controller.popupElement.querySelector<HTMLElement>(
        '[data-status="published"]',
      )
      expect(controller.popupElement.style.display).toBe('block')
      expect(document.activeElement).toBe(allItem)

      allItem?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      )
      expect(document.activeElement).toBe(publishedItem)

      publishedItem?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
      expect(onFilterChange).toHaveBeenCalledWith('published')

      publishedItem?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      )
      expect(controller.popupElement.style.display).toBe('none')
      expect(document.activeElement).toBe(button)

      controller.teardown()
    })

    it('выбирает действие с клавиатуры и возвращает фокус на кнопку после закрытия', () => {
      const onActionChange = vi.fn()
      const controller = createActionFilterDropdownElement(onActionChange, 'all')
      document.body.appendChild(controller.element)
      const button = controller.element.querySelector('button') as HTMLButtonElement

      button.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      )
      const deleteItem =
        controller.popupElement.querySelector<HTMLElement>('[data-action="delete"]')
      const allItem = controller.popupElement.querySelector<HTMLElement>('[data-action="all"]')
      expect(document.activeElement).toBe(allItem)

      allItem?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      )
      expect(document.activeElement).toBe(deleteItem)

      deleteItem?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
      expect(onActionChange).toHaveBeenCalledWith('delete')
      expect(controller.popupElement.style.display).toBe('none')
      expect(document.activeElement).toBe(button)

      controller.teardown()
    })
  })

  describe('перерисовка и замеры', () => {
    it('не пересоздаёт SVG-иконку кнопки при обновлении только счётчиков', () => {
      const controller = createFilterDropdownElement(vi.fn(), 'published')
      controller.updateCounters({ total: 10, published: 4, green: 2, yellow: 1, red: 3 })

      const icon = controller.element.querySelector<HTMLElement>('.nk-select__text .nk-icon')
      const firstSvg = icon?.querySelector('svg')
      expect(firstSvg).toBeTruthy()

      controller.updateCounters({ total: 12, published: 5, green: 2, yellow: 1, red: 4 })
      expect(icon?.querySelector('svg')).toBe(firstSvg)

      controller.setActiveFilter('green')
      expect(icon?.querySelector('svg')).not.toBe(firstSvg)

      controller.teardown()
    })

    it('syncFilterDropdownHeight читает стиль цели один раз и до записи собственных стилей', () => {
      const targetSelect = document.createElement('span')
      targetSelect.className = 'nk-select nk-select_size_m'
      const targetButton = document.createElement('button')
      targetButton.className = 'nk-select__button'
      targetSelect.appendChild(targetButton)

      const dropdown = document.createElement('span')
      const querySpy = vi.spyOn(targetSelect, 'querySelector')
      const styleSpy = vi.spyOn(window, 'getComputedStyle')

      syncFilterDropdownHeight(dropdown, targetSelect)

      expect(querySpy).toHaveBeenCalledTimes(1)
      expect(styleSpy).toHaveBeenCalledTimes(1)
    })
  })

  describe('подготовка прокрутки', () => {
    it('prepareFeedScroll переиспользует переданные карточки и не ищет их повторно', () => {
      const container = document.createElement('div')
      const card = document.createElement('div')
      card.className = 'nk-event-view'
      container.appendChild(card)
      document.body.appendChild(container)

      const querySpy = vi.spyOn(container, 'querySelectorAll')
      const prepared: FeedScrollPreparation = prepareFeedScroll(container, [card])

      expect(prepared.cards).toEqual([card])
      // Карточки уже известны, поэтому повторного поиска карточек быть не должно.
      expect(querySpy).not.toHaveBeenCalledWith('.nk-event-view, [class*="event-view"]')
    })
  })
})
