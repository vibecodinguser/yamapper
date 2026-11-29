/**
 * Режим сдвига объекта стрелками.
 *
 * Инструмент включается кнопкой в нативном тулбаре и живёт, пока пользователь
 * не выключит его повторным нажатием или клавишей Esc. Пока режим включён,
 * стрелки двигают объект на 1 экранный пиксель, Shift — на 10.
 *
 * Удержание стрелки — одна серия: предпросмотр обновляется на каждом повторе,
 * а в историю редактора серия попадает одной записью. Поэтому предпросмотр
 * пишется прямо в геометрию, а на отпускании клавиши правка отдаётся редактору
 * штатным обработчиком (`onChangeElementCoords` / `onChangeCoords`) — иначе
 * `Ctrl+Z` отменял бы по одному пикселю.
 *
 * Логика отделена от DOM: сюда передаётся мост к редактору, поэтому поведение
 * проверяется без живого НЯК.
 */

import type { NudgeEditor, NudgePart } from './bridge'
import {
  firstCoordinate,
  type NudgeMapLike,
  type Point2,
  pixelDeltaToGeoDelta,
  translateCoordinates,
} from './geometry'

/** Шаг стрелки в экранных пикселях. */
export const STEP_PX = 1

/** Шаг с зажатым Shift: тот же вектор, но крупнее. */
export const LARGE_STEP_PX = 10

export type NudgeDirection = 'left' | 'right' | 'up' | 'down'

/** Сдвиг в экранных пикселях: ось Y растёт вниз, как на экране. */
const DIRECTION_DELTA: Record<NudgeDirection, Point2> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
}

export type NudgeOutcome =
  /** Сдвиг показан и ждёт отпускания клавиши. */
  | 'moved'
  /** Серия завершена без движения: писать в историю нечего. */
  | 'unchanged'
  /** Редактор отказал в правке; объект остался на месте. */
  | 'rejected'
  | 'no-editor'
  | 'inactive'

type NudgeSeries = {
  /** Части на начало серии: к ним возвращаемся перед записью в историю. */
  parts: NudgePart[]
  /** Суммарный сдвиг серии в экранных пикселях. */
  offset: Point2
}

type NudgeModeOptions = {
  /** Текущий редактор; `null`, когда редактор закрыт. */
  getEditor: () => NudgeEditor | null
}

export class NudgeMode {
  private active = false
  private series: NudgeSeries | null = null
  private readonly options: NudgeModeOptions

  constructor(options: NudgeModeOptions) {
    this.options = options
  }

  public isActive(): boolean {
    return this.active
  }

  public start(): void {
    this.active = true
    this.series = null
  }

  /** Выключает режим, доводя начатую серию до истории редактора. */
  public stop(): NudgeOutcome {
    const outcome = this.finalize()
    this.active = false
    return outcome
  }

  /** Забывает серию без записи в историю: редактор закрылся или сменился объект. */
  public abort(): void {
    this.series = null
  }

  /** Сдвиг на один шаг; вызывается на каждое нажатие и автоповтор. */
  public step(direction: NudgeDirection, large: boolean): NudgeOutcome {
    if (!this.active) return 'inactive'

    const editor = this.options.getEditor()
    if (!editor) return 'no-editor'

    const parts = editor.getParts()
    if (parts.length === 0) return 'no-editor'

    if (!this.series) this.series = { parts, offset: [0, 0] }

    const step = large ? LARGE_STEP_PX : STEP_PX
    const delta = DIRECTION_DELTA[direction]
    const series = this.series
    series.offset = [series.offset[0] + delta[0] * step, series.offset[1] + delta[1] * step]

    if (!this.preview(editor, series)) {
      this.restore(editor, series.parts)
      this.series = null
      return 'rejected'
    }

    return 'moved'
  }

  /**
   * Завершает серию: возвращает предпросмотр к исходному положению и отдаёт
   * конечные координаты редактору одной командой.
   */
  public finalize(): NudgeOutcome {
    const series = this.series
    this.series = null
    if (!series) return 'unchanged'

    const [dx, dy] = series.offset
    if (dx === 0 && dy === 0) return 'unchanged'

    const editor = this.options.getEditor()
    if (!editor) return 'no-editor'

    const map = editor.getMap()
    const anchor = firstCoordinate(series.parts[0]?.coordinates)
    if (!map || !anchor) return 'no-editor'

    const geoDelta = pixelDeltaToGeoDelta(map, anchor, series.offset)
    if (!geoDelta) return 'no-editor'

    // Предпросмотр возвращается к началу серии: команда редактора должна
    // описать переход «как было → как стало», иначе отмена вернёт не то.
    this.restore(editor, series.parts)

    const moves = series.parts.map((part) => ({
      id: part.id,
      coordinates: translateCoordinates(part.coordinates, geoDelta, part.geometryType),
    }))

    if (!editor.commit(moves)) return 'rejected'
    return 'moved'
  }

  private preview(editor: NudgeEditor, series: NudgeSeries): boolean {
    const geoDelta = this.resolveDelta(editor.getMap(), series)
    if (!geoDelta) return false

    for (const part of series.parts) {
      const coordinates = translateCoordinates(part.coordinates, geoDelta, part.geometryType)
      if (!editor.preview(part, coordinates)) return false
    }
    return true
  }

  private resolveDelta(map: NudgeMapLike | null, series: NudgeSeries): Point2 | null {
    if (!map) return null
    const anchor = firstCoordinate(series.parts[0]?.coordinates)
    if (!anchor) return null
    return pixelDeltaToGeoDelta(map, anchor, series.offset)
  }

  private restore(editor: NudgeEditor, parts: NudgePart[]): void {
    for (const part of parts) editor.preview(part, part.coordinates)
  }
}
