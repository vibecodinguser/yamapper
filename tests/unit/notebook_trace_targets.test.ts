// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startNotebookTraceSync } from '@/lib/notebook_trace_sync'
import {
  createNotebookSnapTargets,
  isNotebookLayerVisible,
  normalizeNotebookRing,
  readNotebookDateText,
  readNotebookTargetDateIso,
} from '@/lib/notebook_trace_targets'
import { installWebpackRuntime, pushWebpackChunk } from './nmaps_webpack_runtime_fixture'

const closedRing = [
  [37.6, 55.7],
  [37.7, 55.7],
  [37.7, 55.8],
  [37.6, 55.7],
]

const openLine = [
  [37.6, 55.7],
  [37.7, 55.7],
  [37.8, 55.8],
]

const buildTrackerDom = (text: string, checked = true): void => {
  document.body.innerHTML = `
    <div class="nk-map-layers-control-view__layer nk-map-layers-control-view__layer_id_tracker ${
      checked ? 'nk-menu-item_checked' : ''
    }">
      <div class="nk-tracker-settings-view__track-selector">
        <span class="nk-button__text">${text}</span>
      </div>
    </div>
  `
}

type ContainerGet = (name: string) => unknown

const buildContainer = (getTrack: ReturnType<typeof vi.fn>): Record<string, unknown> => {
  let container: Record<string, unknown>
  const get: ContainerGet = (name) => {
    if (name === 'di-container') return container
    if (name === 'tracker-service') return { getTrack }
    return null
  }
  container = {
    get,
    registerType: () => {},
    instantiate: () => {},
  }
  return container
}

const installTrackerContainer = (
  globalObject: Record<string, unknown>,
  getTrack: ReturnType<typeof vi.fn>,
): void => {
  const require = installWebpackRuntime(globalObject)
  pushWebpackChunk(globalObject, [
    [1],
    {
      1: (_module, exports) => {
        exports.A = buildContainer(getTrack)
      },
    },
  ])
  require(1)
}

describe('normalizeNotebookRing', () => {
  it('принимает замкнутое кольцо без изменений', () => {
    expect(normalizeNotebookRing(closedRing)).toEqual(closedRing)
  })

  it('отбрасывает открытую линию: в формате Блокнота у пути нет типа', () => {
    expect(normalizeNotebookRing(openLine)).toBeNull()
  })

  it('отбрасывает кольцо меньше чем с тремя уникальными вершинами', () => {
    expect(
      normalizeNotebookRing([
        [37.6, 55.7],
        [37.7, 55.7],
        [37.6, 55.7],
      ]),
    ).toBeNull()
  })

  it('отфильтровывает нечисловые пары', () => {
    expect(
      normalizeNotebookRing([[37.6, 55.7], ['bad'], [37.7, 55.7], [37.7, 55.8], [37.6, 55.7]]),
    ).toEqual(closedRing)
  })

  it('пустое или не-массивное значение — не кольцо', () => {
    expect(normalizeNotebookRing(null)).toBeNull()
    expect(normalizeNotebookRing([])).toBeNull()
  })
})

describe('createNotebookSnapTargets', () => {
  it('берёт только замкнутые пути записи', () => {
    const targets = createNotebookSnapTargets({
      paths: {
        polygon: closedRing,
        line: openLine,
      },
    })

    expect(targets).toEqual([{ id: 'polygon', coordinates: closedRing }])
  })

  it('битая или пустая запись даёт пустой список', () => {
    expect(createNotebookSnapTargets(null)).toEqual([])
    expect(createNotebookSnapTargets({ paths: {} })).toEqual([])
    expect(createNotebookSnapTargets({})).toEqual([])
  })
})

describe('дата и видимость активной записи Блокнота', () => {
  it('читает дату из селекта трека нативного интерфейса', () => {
    buildTrackerDom('Заметки от 13.12.2026')

    expect(readNotebookDateText(document)).toBe('13.12.2026')
    expect(readNotebookTargetDateIso(document)).toBe('2026-12-13')
  })

  it('без даты в интерфейсе возвращает null', () => {
    buildTrackerDom('Заметки «notes»')

    expect(readNotebookDateText(document)).toBeNull()
    expect(readNotebookTargetDateIso(document)).toBeNull()
  })

  it('слой включён только с отметкой checked', () => {
    buildTrackerDom('Заметки от 13.12.2026', true)
    expect(isNotebookLayerVisible(document)).toBe(true)

    buildTrackerDom('Заметки от 13.12.2026', false)
    expect(isNotebookLayerVisible(document)).toBe(false)
  })

  it('пока список слоёв не отрисован, слой считается доступным', () => {
    document.body.innerHTML = ''

    expect(isNotebookLayerVisible(document)).toBe(true)
  })
})

describe('startNotebookTraceSync', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = ''
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('отдаёт кольца активной записи из сервиса трекера', async () => {
    buildTrackerDom('Заметки от 13.12.2026')
    const getTrack = vi.fn().mockResolvedValue({ paths: { polygon: closedRing }, points: {} })
    const globalObject: Record<string, unknown> = {}
    const onTargets = vi.fn()

    const sync = startNotebookTraceSync({ globalObject, onTargets, pollMs: 10 })
    installTrackerContainer(globalObject, getTrack)
    await vi.advanceTimersByTimeAsync(10)

    expect(getTrack).toHaveBeenCalledWith({ name: '2026-12-13' })
    expect(onTargets).toHaveBeenCalledWith([{ id: 'polygon', coordinates: closedRing }])
    sync.stop()
  })

  it('не притягивает к полигонам выключенного слоя «Мой блокнот»', async () => {
    buildTrackerDom('Заметки от 13.12.2026', false)
    const getTrack = vi.fn()
    const globalObject: Record<string, unknown> = {}
    const onTargets = vi.fn()

    const sync = startNotebookTraceSync({ globalObject, onTargets, pollMs: 10 })
    installTrackerContainer(globalObject, getTrack)
    await vi.advanceTimersByTimeAsync(10)

    expect(getTrack).not.toHaveBeenCalled()
    expect(onTargets).not.toHaveBeenCalled()
    sync.stop()
  })

  it('перечитывает запись при смене даты', async () => {
    buildTrackerDom('Заметки от 13.12.2026')
    const getTrack = vi
      .fn()
      .mockResolvedValueOnce({ paths: { first: closedRing } })
      .mockResolvedValueOnce({ paths: { second: closedRing } })
    const globalObject: Record<string, unknown> = {}
    const onTargets = vi.fn()

    const sync = startNotebookTraceSync({ globalObject, onTargets, pollMs: 10 })
    installTrackerContainer(globalObject, getTrack)
    await vi.advanceTimersByTimeAsync(10)

    buildTrackerDom('Заметки от 14.12.2026')
    await vi.advanceTimersByTimeAsync(10)

    expect(getTrack).toHaveBeenLastCalledWith({ name: '2026-12-14' })
    expect(onTargets).toHaveBeenLastCalledWith([{ id: 'second', coordinates: closedRing }])
    sync.stop()
  })

  it('после выключения слоя снимает цели', async () => {
    buildTrackerDom('Заметки от 13.12.2026')
    const getTrack = vi.fn().mockResolvedValue({ paths: { polygon: closedRing } })
    const globalObject: Record<string, unknown> = {}
    const onTargets = vi.fn()

    const sync = startNotebookTraceSync({ globalObject, onTargets, pollMs: 10 })
    installTrackerContainer(globalObject, getTrack)
    await vi.advanceTimersByTimeAsync(10)

    buildTrackerDom('Заметки от 13.12.2026', false)
    await vi.advanceTimersByTimeAsync(10)

    expect(onTargets).toHaveBeenLastCalledWith([])
    sync.stop()
  })

  it('повторяет загрузку записи после временной ошибки', async () => {
    buildTrackerDom('Заметки от 13.12.2026')
    const getTrack = vi
      .fn()
      .mockRejectedValueOnce(new Error('track not loaded'))
      .mockResolvedValueOnce({ paths: { polygon: closedRing } })
    const globalObject: Record<string, unknown> = {}
    const onTargets = vi.fn()

    const sync = startNotebookTraceSync({ globalObject, onTargets, pollMs: 10 })
    installTrackerContainer(globalObject, getTrack)
    await vi.advanceTimersByTimeAsync(10)
    expect(onTargets).toHaveBeenLastCalledWith([])

    await vi.advanceTimersByTimeAsync(10)
    expect(getTrack).toHaveBeenCalledTimes(2)
    expect(onTargets).toHaveBeenLastCalledWith([{ id: 'polygon', coordinates: closedRing }])
    sync.stop()
  })

  it('до появления DI-контейнера молчит и не падает', async () => {
    buildTrackerDom('Заметки от 13.12.2026')
    const globalObject: Record<string, unknown> = {}
    const onTargets = vi.fn()

    const sync = startNotebookTraceSync({ globalObject, onTargets, pollMs: 10 })
    await vi.advanceTimersByTimeAsync(30)

    expect(onTargets).not.toHaveBeenCalled()
    sync.stop()
  })
})
