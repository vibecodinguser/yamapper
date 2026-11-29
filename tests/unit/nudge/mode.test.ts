// @vitest-environment happy-dom

/**
 * Режим сдвига стрелками.
 *
 * Проверяем поведение без DOM: редактор — заглушка с тем же контрактом, что у
 * активности НЯК. Главное здесь — серия нажатий становится одной записью
 * истории, а отказ редактора возвращает объект на место.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { createNudgeBridge } from '@/lib/nudge/bridge'
import { pixelDeltaToGeoDelta, translateCoordinates } from '@/lib/nudge/geometry'
import { LARGE_STEP_PX, NudgeMode, STEP_PX } from '@/lib/nudge/mode'
import { createFakeActivity, FakeGeometry, LINE, POLYGON } from './fake_editor'

const createMode = (activity: unknown): NudgeMode =>
  new NudgeMode({ getEditor: () => createNudgeBridge(activity) })

/** Сдвиг линии на `px` пикселей вправо: в заглушке 1 px = 1e-6 градуса. */
const shiftRight = (line: number[][], px: number): number[][] =>
  line.map(([lat, lng]) => [lat, lng + px * 1e-6])

/**
 * Сравнение координат с допуском: проекция переводит градусы туда и обратно,
 * поэтому младшие разряды расходятся.
 */
const expectCoordinatesCloseTo = (actual: unknown, expected: number[][], digits = 9): void => {
  const points = actual as number[][]
  expect(points).toHaveLength(expected.length)
  points.forEach((point, index) => {
    expect(point).toHaveLength(expected[index].length)
    point.forEach((value, axis) => {
      expect(value).toBeCloseTo(expected[index][axis], digits)
    })
  })
}

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('сдвиг частей контура', () => {
  it('двигает все части одним вектором, не трогая историю до отпускания', () => {
    const fake = createFakeActivity({
      elements: [
        { id: 'a', coordinates: LINE },
        { id: 'b', coordinates: shiftRight(LINE, 100) },
      ],
    })
    const mode = createMode(fake.activity)

    mode.start()
    expect(mode.step('right', false)).toBe('moved')

    expectCoordinatesCloseTo(fake.parts().a, shiftRight(LINE, STEP_PX))
    expectCoordinatesCloseTo(fake.parts().b, shiftRight(shiftRight(LINE, 100), STEP_PX))
    // Предпросмотр мимо истории: запись появится только на отпускании.
    expect(fake.commands.depth).toBe(0)
  })

  it('серия нажатий становится одной записью, отмена возвращает начало', () => {
    const fake = createFakeActivity()
    const mode = createMode(fake.activity)

    mode.start()
    mode.step('right', false)
    mode.step('right', false)
    mode.step('down', false)
    expect(mode.finalize()).toBe('moved')

    expectCoordinatesCloseTo(
      fake.parts()['el-1'],
      LINE.map(([lat, lng]) => [lat + 1e-6, lng + 2e-6]),
    )
    expect(fake.commands.depth).toBe(1)

    fake.commands.undo()
    expect(fake.parts()).toEqual({ 'el-1': LINE })

    fake.commands.redo()
    expectCoordinatesCloseTo(
      fake.parts()['el-1'],
      LINE.map(([lat, lng]) => [lat + 1e-6, lng + 2e-6]),
    )
  })

  it('Shift двигает крупнее', () => {
    const fake = createFakeActivity()
    const mode = createMode(fake.activity)

    mode.start()
    mode.step('right', true)
    mode.finalize()

    expectCoordinatesCloseTo(fake.parts()['el-1'], shiftRight(LINE, LARGE_STEP_PX))
  })

  it('следующая серия — новая запись истории', () => {
    const fake = createFakeActivity()
    const mode = createMode(fake.activity)

    mode.start()
    mode.step('right', false)
    mode.finalize()
    mode.step('right', false)
    mode.finalize()

    expect(fake.commands.depth).toBe(2)
  })

  it('без движения в историю ничего не пишет', () => {
    const fake = createFakeActivity()
    const mode = createMode(fake.activity)

    mode.start()
    expect(mode.finalize()).toBe('unchanged')
    expect(fake.commands.depth).toBe(0)
  })

  it('выключение режима закрывает серию', () => {
    const fake = createFakeActivity()
    const mode = createMode(fake.activity)

    mode.start()
    mode.step('right', false)
    expect(mode.stop()).toBe('moved')

    expect(fake.commands.depth).toBe(1)
    expectCoordinatesCloseTo(fake.parts()['el-1'], shiftRight(LINE, STEP_PX))
  })

  it('отказ редактора возвращает объект на место и не пишет историю', () => {
    const fake = createFakeActivity({ rejectChanges: true })
    const mode = createMode(fake.activity)

    mode.start()
    mode.step('right', false)
    expect(mode.finalize()).toBe('rejected')

    expect(fake.parts()).toEqual({ 'el-1': LINE })
    expect(fake.commands.depth).toBe(0)
  })

  it('сброс серии не двигает объект в истории', () => {
    const fake = createFakeActivity()
    const mode = createMode(fake.activity)

    mode.start()
    mode.step('right', false)
    mode.abort()

    expect(fake.commands.depth).toBe(0)
  })
})

describe('сдвиг простой геометрии', () => {
  it('двигает геометрию объекта через onChangeCoords', () => {
    const fake = createFakeActivity({ geometry: { coordinates: LINE } })
    const mode = createMode(fake.activity)

    mode.start()
    mode.step('left', false)
    expectCoordinatesCloseTo(fake.objectCoordinates(), shiftRight(LINE, -STEP_PX))

    expect(mode.finalize()).toBe('moved')
    expect(fake.commands.depth).toBe(1)

    fake.commands.undo()
    expect(fake.objectCoordinates()).toEqual(LINE)
  })

  it('не двигает контур: части контура важнее геометрии объекта', () => {
    const fake = createFakeActivity()
    const bridge = createNudgeBridge(fake.activity)

    expect(bridge?.getScope()).toBe('elements')
    expect(bridge?.getParts().map((part) => part.id)).toEqual(['el-1'])
  })
})

describe('перевод пикселей в координаты', () => {
  // Как у ymaps: координаты [широта, долгота], глобальные пиксели — [x, y],
  // где x — долгота, y — широта.
  const map = {
    getZoom: () => 16,
    options: {
      get: () => ({
        toGlobalPixels: (coords: number[]) => [coords[1] * 1e6, coords[0] * 1e6],
        fromGlobalPixels: (point: number[]) => [point[1] / 1e6, point[0] / 1e6],
      }),
    },
  }

  it('использует обратную проекцию карты', () => {
    const right = pixelDeltaToGeoDelta(map, [41.42, 44.84], [1, 0])
    expect(right?.[0]).toBeCloseTo(0, 12)
    expect(right?.[1]).toBeCloseTo(1e-6, 12)

    const down = pixelDeltaToGeoDelta(map, [41.42, 44.84], [0, 1])
    expect(down?.[0]).toBeCloseTo(1e-6, 12)
    expect(down?.[1]).toBeCloseTo(0, 12)
  })

  it('обходится без обратной проекции: локальный якобиан', () => {
    const withoutInverse = {
      getZoom: () => 16,
      options: {
        get: () => ({
          toGlobalPixels: (coords: number[]) => [coords[1] * 1e6, coords[0] * 1e6],
        }),
      },
    }

    const delta = pixelDeltaToGeoDelta(withoutInverse, [41.42, 44.84], [10, 0])
    expect(delta?.[0]).toBeCloseTo(0, 12)
    expect(delta?.[1]).toBeCloseTo(10e-6, 12)
  })

  it('возвращает null без проекции', () => {
    expect(
      pixelDeltaToGeoDelta(
        { getZoom: () => 16, options: { get: () => undefined } },
        [0, 0],
        [1, 0],
      ),
    ).toBeNull()
  })
})

describe('перенос координат любой формы', () => {
  const delta: [number, number] = [1e-6, 2e-6]

  it('переносит линию', () => {
    expect(translateCoordinates(LINE, delta)).toEqual(
      LINE.map(([lat, lng]) => [lat + 1e-6, lng + 2e-6]),
    )
  })

  it('переносит полигон', () => {
    expect(translateCoordinates(POLYGON, delta)).toEqual(
      POLYGON.map((ring) => ring.map(([lat, lng]) => [lat + 1e-6, lng + 2e-6])),
    )
  })

  it('у круга переносит центр, а не радиус', () => {
    expect(translateCoordinates([[41.42, 44.84], 120], delta, 'Circle')).toEqual([
      [41.42 + 1e-6, 44.84 + 2e-6],
      120,
    ])
  })

  it('не трогает пустую геометрию', () => {
    expect(translateCoordinates([], delta)).toEqual([])
  })
})

describe('доступность сдвига', () => {
  it('без менеджера команд кнопка недоступна', () => {
    const fake = createFakeActivity({ withoutCommandManager: true })
    const bridge = createNudgeBridge(fake.activity)

    expect(bridge?.getUnavailableReason()).toBe('commands')
  })

  it('без обработчика правки кнопка недоступна', () => {
    const fake = createFakeActivity({ geometry: { coordinates: LINE }, withoutChangeHandler: true })
    const bridge = createNudgeBridge(fake.activity)

    expect(bridge?.getUnavailableReason()).toBe('no-handler')
  })

  it('без геометрии двигать нечего', () => {
    const fake = createFakeActivity({ elements: [] })
    const bridge = createNudgeBridge(fake.activity)

    expect(bridge?.getScope()).toBeNull()
    expect(bridge?.getUnavailableReason()).toBe('nothing')
  })

  it('не считает редактором посторонний объект', () => {
    expect(createNudgeBridge({})).toBeNull()
    expect(createNudgeBridge(null)).toBeNull()
  })

  it('не падает на геометрии без координат', () => {
    const geometry = new FakeGeometry(undefined)
    const fake = createFakeActivity()
    const attrs = fake.activity.onViewAttrsRequest as () => Record<string, unknown>
    fake.activity.onViewAttrsRequest = (() => ({
      ...attrs(),
      elements: { get: () => [{ getId: () => 'broken', getGeometry: () => geometry }] },
    })) as never

    expect(createNudgeBridge(fake.activity)?.getParts()).toEqual([])
  })
})
