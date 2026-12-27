import { vi } from 'vitest'
import type { ClipboardPart } from '@/lib/geometry_clipboard/types'

type Command = { apply: () => void; undo: () => void; redo?: () => void }

export const LINE: number[][] = [
  [37.5, 55.7],
  [37.51, 55.71],
]

export const LINE_TWO: number[][] = [
  [37.6, 55.8],
  [37.61, 55.81],
]

class FakeGeometry {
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

class FakeGeoObject {
  constructor(
    private readonly id: string,
    private readonly geometry: FakeGeometry,
    private readonly categoryId = 'test_el',
  ) {}

  getId(): string {
    return this.id
  }

  getCategoryId(): string {
    return this.categoryId
  }

  getGeometry(): FakeGeometry {
    return this.geometry
  }
}

class FakeCollection {
  private items: FakeGeoObject[] = []
  public failOnAddCount = 0

  constructor(private readonly onAdd?: (item: FakeGeoObject) => void) {}

  get(): FakeGeoObject[] {
    return this.items
  }

  add(item: FakeGeoObject): this {
    if (this.failOnAddCount > 0) {
      this.failOnAddCount -= 1
      throw new Error('collection rejected element')
    }
    if (this.items.some((existing) => existing.getId() === item.getId())) return this
    this.items.push(item)
    this.onAdd?.(item)
    return this
  }

  remove(item: FakeGeoObject): this {
    this.items = this.items.filter((candidate) => candidate !== item)
    return this
  }
}

class FakeRelation {
  private items: FakeGeoObject[] = []

  addGeoObject(item: FakeGeoObject): void {
    if (!this.items.includes(item)) this.items.push(item)
  }

  removeGeoObject(item: FakeGeoObject): void {
    this.items = this.items.filter((candidate) => candidate !== item)
  }

  get(): FakeGeoObject[] {
    return this.items
  }
}

class FakeCommandManager {
  private history: Command[] = []
  private position = 0
  public rejected = false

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
    const command = this.history[this.position]
    command.redo?.()
    this.position += 1
  }

  get depth(): number {
    return this.history.length
  }
}

type FakeEditorParams = {
  elements?: Array<{ id: string; coordinates: number[][] }>
  geometry?: { coordinates: unknown; type?: string }
  withoutCommandManager?: boolean
  rejectSecondChange?: boolean
}

export const createFakeEditor = ({
  elements = [{ id: 'el-1', coordinates: LINE }],
  geometry,
  withoutCommandManager = false,
  rejectSecondChange = false,
}: FakeEditorParams = {}) => {
  const commands = new FakeCommandManager()
  const relation = new FakeRelation()
  const watched = new Set<FakeGeometry>()
  const collection = new FakeCollection((item) => watched.add(item.getGeometry()))
  const geometryRestrictionsManager = {
    stopWatching: (item: FakeGeometry) => {
      watched.delete(item)
    },
  }

  for (const element of elements) {
    collection.add(new FakeGeoObject(element.id, new FakeGeometry(element.coordinates)))
  }

  const changeCalls = { count: 0 }
  const onChangeElementCoords = vi.fn((element: FakeGeoObject, coordinates: unknown) => {
    changeCalls.count += 1
    if (rejectSecondChange && changeCalls.count === 2) return
    const geometry = element.getGeometry()
    const previous = geometry.getCoordinates()
    commands.apply({
      apply: () => geometry.setCoordinates(coordinates),
      undo: () => geometry.setCoordinates(previous),
      redo: () => geometry.setCoordinates(coordinates),
    })
  })

  const objectGeometry = geometry
    ? new FakeGeometry(geometry.coordinates, geometry.type ?? 'LineString')
    : null

  const onChangeCoords = vi.fn((payload: { coords: unknown }) => {
    if (!objectGeometry) return
    const previous = objectGeometry.getCoordinates()
    commands.apply({
      apply: () => objectGeometry.setCoordinates(payload.coords),
      undo: () => objectGeometry.setCoordinates(previous),
      redo: () => objectGeometry.setCoordinates(payload.coords),
    })
  })

  const geoObject = {
    getId: () => 'object-1',
    getCategoryId: () => 'test_object',
    getSlavesByRole: (role: string) => (role === 'part' ? relation : null),
    getGeometry: () => objectGeometry,
  }

  let created = 0
  const geoObjectFactory = {
    createGeoObject: (params: { categoryId: string; geometry: FakeGeometry }) => {
      created += 1
      return new FakeGeoObject(`new-${created}`, params.geometry, params.categoryId)
    },
  }

  const geometryFactory = {
    createPolyline: (coordinates: number[][]) => new FakeGeometry(coordinates),
  }

  const attrs = objectGeometry
    ? {
        geoObject,
        onChangeCoords,
      }
    : {
        geoObject,
        elementRoleId: 'part',
        elementCategoryId: 'test_el',
        elements: collection,
        geoObjectFactory,
        geometryFactory,
        geometryRestrictionsManager,
        onChangeElementCoords,
      }

  const activity = {
    params: { geoObject, elementRoleId: 'part' },
    $KN: withoutCommandManager ? null : commands,
    onViewAttrsRequest: () => attrs,
  }

  return {
    activity,
    commands,
    collection,
    relation,
    watched,
    onChangeElementCoords,
    onChangeCoords,
    drawnIds: (): string[] => collection.get().map((item) => item.getId()),
    drawnCoords: (): Record<string, unknown> =>
      Object.fromEntries(
        collection.get().map((item) => [item.getId(), item.getGeometry().getCoordinates()]),
      ),
    objectCoords: (): unknown => objectGeometry?.getCoordinates() ?? null,
  }
}

export const partsFrom = (...lines: number[][][]): ClipboardPart[] =>
  lines.map((coordinates) => ({ coordinates, name: null }))
