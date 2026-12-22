import { observeWebpackModules } from '@/lib/nmaps_webpack_module_observer'
import {
  createNotebookSnapTargets,
  isNotebookLayerVisible,
  readNotebookTargetDateIso,
} from '@/lib/notebook_trace_targets'
import { getExportValues, isFunction } from '@/lib/tracing/contracts'
import type { PolygonSnapTarget } from '@/lib/tracing/types'

/**
 * Цели трассировки из нативного Блокнота.
 *
 * Геометрию отдаёт сервис трекера редактора (`tracker-service`) — тот самый,
 * что рисует объекты Блокнота. Это снимает сразу несколько допущений: не нужен
 * вход в Яндекс.Диск и его разрешения, не нужно угадывать формат папок и дату
 * на Диске, а контуры гарантированно совпадают с нарисованными.
 *
 * Сервис живёт в DI-контейнере редактора. Контейнер ловим через тот же
 * наблюдатель webpack-модулей, что и адаптер трассировки: модуль контейнера
 * исполняется при загрузке `app-bundle`.
 */

type DiContainer = {
  get: (name: string) => unknown
}

type NotebookTrack = {
  paths?: unknown
  points?: unknown
}

type TrackerService = {
  getTrack: (track: { name: string }) => Promise<NotebookTrack>
}

const DEFAULT_POLL_MS = 2000

const isDiContainer = (value: unknown): value is DiContainer => {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  if (
    !isFunction(candidate.get) ||
    !isFunction(candidate.registerType) ||
    !isFunction(candidate.instantiate)
  ) {
    return false
  }
  try {
    return candidate.get.call(value, 'di-container') === value
  } catch {
    return false
  }
}

const isTrackerService = (value: unknown): value is TrackerService =>
  Boolean(value && typeof value === 'object' && isFunction((value as TrackerService).getTrack))

export type NotebookTraceSyncOptions = {
  root?: ParentNode
  globalObject?: Record<string, unknown>
  /** Куда отдавать контуры: пустой список означает «целей больше нет». */
  onTargets: (targets: PolygonSnapTarget[]) => void
  pollMs?: number
}

export type NotebookTraceSync = {
  /** Остановить опрос и не отправлять больше целей. */
  stop: () => void
}

/**
 * Следит за активной записью Блокнота и отдаёт её полигоны в трассировку.
 *
 * Запись перечитывается при смене даты и после повторного включения слоя:
 * сервис кэширует загруженные треки, поэтому опрос раз в две секунды не
 * создаёт запросов к сети.
 */
export const startNotebookTraceSync = ({
  root = document,
  globalObject = globalThis as unknown as Record<string, unknown>,
  onTargets,
  pollMs = DEFAULT_POLL_MS,
}: NotebookTraceSyncOptions): NotebookTraceSync => {
  let container: DiContainer | null = null
  let appliedDate: string | null = null
  let inFlight = false
  let stopped = false

  const stopObserver = observeWebpackModules(globalObject, 'webpackChunknmaps', (moduleExports) => {
    if (container) return
    for (const value of getExportValues(moduleExports)) {
      if (isDiContainer(value)) {
        container = value
        return
      }
    }
  })

  const getTrackerService = (): TrackerService | null => {
    if (!container) return null
    try {
      const service = container.get('tracker-service')
      return isTrackerService(service) ? service : null
    } catch {
      return null
    }
  }

  const clearTargets = (): void => {
    if (appliedDate === null) return
    appliedDate = null
    onTargets([])
  }

  const tick = async (): Promise<void> => {
    if (stopped || inFlight) return

    const date = readNotebookTargetDateIso(root)
    if (!date || !isNotebookLayerVisible(root)) {
      clearTargets()
      return
    }

    const tracker = getTrackerService()
    if (!tracker) return
    if (date === appliedDate) return

    inFlight = true
    try {
      const track = await tracker.getTrack({ name: date })
      if (stopped) return
      appliedDate = date
      onTargets(createNotebookSnapTargets(track))
    } catch {
      // Запись могла ещё не загрузиться (например, сразу после открытия
      // страницы) или запрос временно упал. Не запоминаем дату как
      // применённую: на следующем тике попробуем снова, иначе притяжка
      // пропадала бы до смены записи или переключения слоя.
      if (stopped) return
      onTargets([])
    } finally {
      inFlight = false
    }
  }

  const timer = globalThis.setInterval(() => {
    void tick()
  }, pollMs)
  void tick()

  return {
    stop: () => {
      stopped = true
      globalThis.clearInterval(timer)
      stopObserver()
    },
  }
}
