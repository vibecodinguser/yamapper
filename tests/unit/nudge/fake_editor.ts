/**
 * Редактор НЯК в миниатюре для инструмента сдвига.
 *
 * Повторяет то, на что опирается инструмент: активность с контрактом
 * `start` / `onStart` / `onViewAttrsRequest` / `stop` / `isStarted`, геометрию,
 * которую можно двигать, обработчик правки и менеджер команд.
 *
 * Проекция: градусы в «пиксели» с шагом 1e6, поэтому 1 экранный пиксель —
 * ровно 1e-6 градуса. Обратная проекция есть, чтобы проверять точный путь.
 */
import { vi } from 'vitest'

export const LINE: number[][] = [
  [41.42, 44.84],
  [41.421, 44.84],
  [41.422, 44.84],
]

export const POLYGON: number[][][] = [
  [
    [41.42, 44.84],
    [41.42, 44.841],
    [41.421, 44.841],
    [41.42, 44.84],
  ],
]

type Command = { apply: () => void; undo: () => void; redo: () => void }

export class FakeGeometry {
  constructor(
    private coordinates: unknown,
    private readonly type = 'LineString',
  ) {}

  getType(): string {
    return this.type
  }

  getCoordinates(): unknown {
    return this.coordinates
  }

  setCoordinates(coordinates: unknown): this {
    this.coordinates = coordinates
    return this
  }
}

export type FakeElement = {
  id: string
  coordinates: unknown
  type?: string
}

export type FakeActivityParams = {
  elements?: FakeElement[]
  /** Простая геометрия объекта вместо частей контура. */
  geometry?: { coordinates: unknown; type?: string }
  /**
   * `getGeometry()` объекта бросает исключение, как у контейнера контура:
   * своей геометрии у него нет. Разбор не должен на этом падать.
   */
  throwingObjectGeometry?: boolean
  /** Обработчика правки нет: инструмент должен быть недоступен. */
  withoutChangeHandler?: boolean
  /** Менеджера команд нет: сдвиг нельзя было бы отменить. */
  withoutCommandManager?: boolean
  /** Редактор отказывает в правке: команда не появляется. */
  rejectChanges?: boolean
  /** У карты нет обратной проекции: проверяется запасной путь через якобиан. */
  withoutInverseProjection?: boolean
}

/** Менеджер команд редактора: история с отменой и повтором. */
export class FakeCommandManager {
  private history: Command[] = []
  private position = 0

  apply(command: Command): void {
    this.history.splice(this.position, this.history.length - this.position, command)
    this.position += 1
    command.apply()
  }

  canUndo(): boolean {
    return this.position > 0
  }

  undo(): void {
    if (!this.canUndo()) return
    this.position -= 1
    this.history[this.position].undo()
  }

  canRedo(): boolean {
    return this.position < this.history.length
  }

  redo(): void {
    if (!this.canRedo()) return
    this.history[this.position].redo()
    this.position += 1
  }

  get depth(): number {
    return this.history.length
  }
}

const createFakeMap = (withInverse: boolean) => {
  // Как у ymaps: порядок координат [широта, долгота], глобальные пиксели —
  // [долгота, широта]. 1 пиксель = 1e-6 градуса.
  const projection: Record<string, unknown> = {
    toGlobalPixels: (coords: number[]) => [coords[1] * 1e6, coords[0] * 1e6],
  }
  if (withInverse) {
    projection.fromGlobalPixels = (point: number[]) => [point[1] / 1e6, point[0] / 1e6]
  }

  return {
    getZoom: () => 16,
    options: { get: (name: string) => (name === 'projection' ? projection : undefined) },
  }
}

type FakeGeoObject = {
  getId: () => string
  getCategoryId: () => string
  getGeometry: () => FakeGeometry
}

export const createFakeActivity = ({
  elements = [{ id: 'el-1', coordinates: LINE }],
  geometry,
  throwingObjectGeometry = false,
  withoutChangeHandler = false,
  withoutCommandManager = false,
  rejectChanges = false,
  withoutInverseProjection = false,
}: FakeActivityParams = {}) => {
  const map = createFakeMap(!withoutInverseProjection)
  const commands = new FakeCommandManager()

  const objects: FakeGeoObject[] = []

  /** Добавляет часть в коллекцию: так редактор отдаёт догрузившиеся элементы. */
  const addElement = (element: FakeElement): void => {
    const elementGeometry = new FakeGeometry(element.coordinates, element.type ?? 'LineString')
    objects.push({
      getId: () => element.id,
      getCategoryId: () => 'vegetation_el',
      getGeometry: () => elementGeometry,
    })
  }

  elements.forEach(addElement)

  const collection = {
    get: () => objects,
  }

  // Как в редакторе: правка координат — команда в менеджере, а не запись в геометрию.
  const onChangeElementCoords = vi.fn((element: FakeGeoObject, coordinates: unknown) => {
    if (rejectChanges) return
    const target = element.getGeometry()
    const previous = target.getCoordinates()
    commands.apply({
      apply: () => {
        target.setCoordinates(coordinates)
      },
      undo: () => {
        target.setCoordinates(previous)
      },
      redo: () => {
        target.setCoordinates(coordinates)
      },
    })
  })

  const objectGeometry = geometry
    ? new FakeGeometry(geometry.coordinates, geometry.type ?? 'LineString')
    : null

  const onChangeCoords = vi.fn((payload: { coords: unknown }) => {
    if (!objectGeometry || rejectChanges) return
    const previous = objectGeometry.getCoordinates()
    commands.apply({
      apply: () => {
        objectGeometry.setCoordinates(payload.coords)
      },
      undo: () => {
        objectGeometry.setCoordinates(previous)
      },
      redo: () => {
        objectGeometry.setCoordinates(payload.coords)
      },
    })
  })

  const geoObject = {
    getId: () => 'object-1',
    getCategoryId: () => 'some_object',
    getGeometry: () => {
      if (throwingObjectGeometry) throw new Error('contour has no own geometry')
      return objectGeometry
    },
  }

  const viewAttrs = geometry
    ? {
        map,
        geoObject,
        onChangeCoords: withoutChangeHandler ? undefined : onChangeCoords,
      }
    : {
        map,
        geoObject,
        elements: collection,
        onChangeElementCoords: withoutChangeHandler ? undefined : onChangeElementCoords,
      }

  class FakeActivity {
    public params = { geoObject }
    public started = false
    /** Имя поля в бандле минифицировано: инструмент не должен на него опираться. */
    public $KN = withoutCommandManager ? null : commands

    start() {
      this.started = true
      return this
    }

    onStart() {
      return true
    }

    stop() {
      this.started = false
      return this
    }

    onStop() {}

    isStarted() {
      return this.started
    }

    onViewAttrsRequest() {
      return viewAttrs
    }
  }

  return {
    activity: new FakeActivity(),
    commands,
    onChangeElementCoords,
    onChangeCoords,
    map,
    addElement,
    /** Что видит пользователь: координаты частей контура. */
    parts: (): Record<string, unknown> =>
      Object.fromEntries(
        objects.map((item) => [item.getId(), item.getGeometry().getCoordinates()]),
      ),
    /** Координаты простой геометрии объекта. */
    objectCoordinates: (): unknown => objectGeometry?.getCoordinates() ?? null,
  }
}
