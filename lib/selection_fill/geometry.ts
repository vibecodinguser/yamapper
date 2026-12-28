/**
 * Геометрия заливки выделения: замкнутые кольца и их вложенность.
 *
 * Линейные объекты Народной карты могут состоять из нескольких частей, а
 * кольца могут быть вложены друг в друга: контур водоёма с островом внутри
 * озера. Для Яндекс.Карт отверстие — это кольцо после внешнего кольца в
 * координатах полигона, поэтому кольца сначала собираем, затем раскладываем
 * по вложенности: чётная глубина — внешний контур, нечётная — отверстие.
 */

export type LineCoordinates = number[][]

export type FillPolygon = {
  outer: LineCoordinates
  holes: LineCoordinates[]
}

type GeometryLike = {
  getType?: () => string
  getCoordinates?: () => unknown
  isTypeOf?: (type: string) => boolean
}

type RelationLike = {
  getCurrentGeoObjects?: () => unknown
  getGeoObjects?: () => unknown
}

type GeoObjectLike = {
  getGeometry?: () => GeometryLike | null
  getSlaves?: () => unknown
}

const SAME_POINT_EPS = 1e-12
/** Допуск стыковки концов соседних частей контура в градусах (~0.1 мм). */
const JOIN_EPS = 1e-9
const MIN_RING_AREA = 1e-20
const MAX_TRAVERSAL_DEPTH = 12

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isPoint = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.length >= 2 &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1])

/** Проверяет, что значение — ломаная из точек `[долгота, широта]`. */
export const isLineCoordinates = (value: unknown): value is LineCoordinates =>
  Array.isArray(value) && value.length >= 2 && value.every(isPoint)

const isSamePoint = (left: number[], right: number[]): boolean =>
  Math.abs(left[0] - right[0]) <= SAME_POINT_EPS && Math.abs(left[1] - right[1]) <= SAME_POINT_EPS

/** Кольцо замкнуто: первая и последняя точки совпадают, вершин достаточно. */
export const isClosedRing = (coordinates: LineCoordinates): boolean =>
  coordinates.length >= 4 && isSamePoint(coordinates[0], coordinates[coordinates.length - 1])

const signedArea = (coordinates: LineCoordinates): number => {
  let area = 0
  for (let index = 0; index < coordinates.length - 1; index += 1) {
    const current = coordinates[index]
    const next = coordinates[index + 1]
    area += current[0] * next[1] - next[0] * current[1]
  }
  return area / 2
}

export const ringArea = (coordinates: LineCoordinates): number => Math.abs(signedArea(coordinates))

const ringKey = (coordinates: LineCoordinates): string =>
  coordinates.map((point) => `${point[0]},${point[1]}`).join(';')

const isPointInRing = (point: number[], ring: LineCoordinates): boolean => {
  let inside = false
  const length = ring.length - 1
  for (let index = 0, previous = length - 1; index < length; previous = index, index += 1) {
    const currentPoint = ring[index]
    const previousPoint = ring[previous]
    const intersects =
      currentPoint[1] > point[1] !== previousPoint[1] > point[1] &&
      point[0] <
        ((previousPoint[0] - currentPoint[0]) * (point[1] - currentPoint[1])) /
          (previousPoint[1] - currentPoint[1]) +
          currentPoint[0]
    if (intersects) inside = !inside
  }
  return inside
}

/**
 * Точка строго внутри кольца, не на его границе.
 *
 * Первая вершина не годится для проверки вложенности: у контуров, которые
 * касаются друг друга (например, после пересечения с другим объектом), она
 * может лежать на границе соседнего кольца, и точка попадания считается
 * неоднозначно. Поэтому берём середину самого широкого интервала на
 * горизонтальном скане между соседними уровнями вершин.
 */
const findRingInteriorPoint = (ring: LineCoordinates): number[] | null => {
  const vertexCount = ring.length - 1
  if (vertexCount < 3) return null
  const yLevels: number[] = []
  for (let index = 0; index < vertexCount; index += 1) {
    const y = Number(ring[index][1])
    if (Number.isFinite(y)) yLevels.push(y)
  }
  if (yLevels.length < 3) return null
  const uniqueY = Array.from(new Set(yLevels)).sort((left, right) => left - right)
  for (let level = 0; level < uniqueY.length - 1; level += 1) {
    const low = uniqueY[level]
    const high = uniqueY[level + 1]
    if (high - low <= SAME_POINT_EPS) continue
    const y = (low + high) / 2
    const intersections: number[] = []
    for (let index = 0; index < vertexCount; index += 1) {
      const start = ring[index]
      const end = ring[(index + 1) % vertexCount]
      const startY = Number(start[1])
      const endY = Number(end[1])
      if (startY > y === endY > y) continue
      const startX = Number(start[0])
      const endX = Number(end[0])
      intersections.push(startX + ((endX - startX) * (y - startY)) / (endY - startY))
    }
    intersections.sort((left, right) => left - right)
    let best: number[] | null = null
    let bestWidth = 0
    for (let index = 0; index + 1 < intersections.length; index += 2) {
      const width = intersections[index + 1] - intersections[index]
      if (width > bestWidth) {
        bestWidth = width
        best = [(intersections[index] + intersections[index + 1]) / 2, y]
      }
    }
    if (best) return best
  }
  return null
}

/** Оставляет только корректные замкнутые кольца и убирает их дубли. */
export const uniqueClosedRings = (rings: readonly LineCoordinates[]): LineCoordinates[] => {
  const seen = new Set<string>()
  const result: LineCoordinates[] = []

  for (const ring of rings) {
    if (!isLineCoordinates(ring) || !isClosedRing(ring) || ringArea(ring) <= MIN_RING_AREA) {
      continue
    }
    const key = ringKey(ring)
    if (seen.has(key)) continue
    seen.add(key)
    result.push(ring)
  }

  return result
}

/**
 * Раскладывает замкнутые кольца по полигонам с отверстиями.
 *
 * Кольцо считается отверстием, если оно лежит внутри другого кольца. Если
 * внутри отверстия есть остров, он снова становится внешним контуром.
 */
export const buildFillPolygons = (inputRings: readonly LineCoordinates[]): FillPolygon[] => {
  const rings = uniqueClosedRings(inputRings)
  if (rings.length === 0) return []

  const areas = rings.map(ringArea)
  const probes = rings.map(findRingInteriorPoint)
  const parents = rings.map((ring, ringIndex) => {
    let parentIndex = -1
    let parentArea = Number.POSITIVE_INFINITY
    const probe = probes[ringIndex] ?? ring[0]

    for (let candidateIndex = 0; candidateIndex < rings.length; candidateIndex += 1) {
      if (candidateIndex === ringIndex) continue
      if (areas[candidateIndex] <= areas[ringIndex]) continue
      if (!isPointInRing(probe, rings[candidateIndex])) continue
      if (areas[candidateIndex] < parentArea) {
        parentIndex = candidateIndex
        parentArea = areas[candidateIndex]
      }
    }

    return parentIndex
  })

  const depths = rings.map(() => -1)
  const depthOf = (index: number, stack: Set<number>): number => {
    if (depths[index] >= 0) return depths[index]
    const parentIndex = parents[index]
    if (parentIndex < 0 || stack.has(index)) {
      depths[index] = 0
      return 0
    }
    stack.add(index)
    const depth = depthOf(parentIndex, stack) + 1
    stack.delete(index)
    depths[index] = depth
    return depth
  }

  for (let index = 0; index < rings.length; index += 1) depthOf(index, new Set())

  const holesByOuter = new Map<number, LineCoordinates[]>()
  for (let index = 0; index < rings.length; index += 1) {
    const depth = depths[index]
    const parentIndex = parents[index]
    if (depth % 2 === 1 && parentIndex >= 0) {
      const holes = holesByOuter.get(parentIndex) ?? []
      holes.push(rings[index])
      holesByOuter.set(parentIndex, holes)
    }
  }

  const polygons: FillPolygon[] = []
  for (let index = 0; index < rings.length; index += 1) {
    if (depths[index] % 2 !== 0) continue
    polygons.push({
      outer: rings[index],
      holes: holesByOuter.get(index) ?? [],
    })
  }
  return polygons
}

type OpenContourEdge = {
  a: number
  b: number
  points: LineCoordinates
  active: boolean
}

type HalfEdge = {
  id: number
  edgeIndex: number
  from: number
  to: number
  reverse: boolean
}

const createEndpointIndex = () => {
  const vertices: { coordinate: number[] }[] = []
  const cells = new Map<string, number[]>()

  const cellKey = (point: number[]): string =>
    `${Math.round(point[0] / JOIN_EPS)},${Math.round(point[1] / JOIN_EPS)}`

  const find = (point: number[]): number => {
    const cellX = Math.round(point[0] / JOIN_EPS)
    const cellY = Math.round(point[1] / JOIN_EPS)
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const bucket = cells.get(`${cellX + dx},${cellY + dy}`)
        if (!bucket) continue
        for (const index of bucket) {
          const coordinate = vertices[index].coordinate
          if (
            Math.abs(coordinate[0] - point[0]) <= JOIN_EPS &&
            Math.abs(coordinate[1] - point[1]) <= JOIN_EPS
          ) {
            return index
          }
        }
      }
    }
    return -1
  }

  const add = (point: number[]): number => {
    const existing = find(point)
    if (existing >= 0) return existing

    const index = vertices.length
    vertices.push({ coordinate: point.slice() })
    const key = cellKey(point)
    const bucket = cells.get(key) ?? []
    bucket.push(index)
    cells.set(key, bucket)
    return index
  }

  return { vertices, add }
}

const readHalfEdgeAngle = (
  half: HalfEdge,
  edge: OpenContourEdge,
  vertices: readonly { coordinate: number[] }[],
): number => {
  const from = vertices[half.from].coordinate
  const oriented = half.reverse ? [...edge.points].reverse() : edge.points
  const next = oriented[1] ?? from
  return Math.atan2(next[1] - from[1], next[0] - from[0])
}

/**
 * Собирает замкнутые контуры из линейных частей.
 *
 * В Народной карте контур растительности или АТД часто состоит из нескольких
 * открытых линий: конец одной совпадает с началом соседней. Поэтому одних
 * замкнутых линий недостаточно — из связного набора частей нужно пройти цикл.
 * Открытые цепочки после удаления тупиков в циклы не попадают.
 */
export const assembleClosedRings = (lines: readonly LineCoordinates[]): LineCoordinates[] => {
  const rings: LineCoordinates[] = []
  const rawEdges: { a: number; b: number; points: LineCoordinates }[] = []
  const endpoints = createEndpointIndex()
  const seenLines = new Set<string>()

  for (const line of lines) {
    if (!isLineCoordinates(line)) continue
    // Одни и те же части могут прийти из коллекции активности и из
    // топологии контура — повторный отрезок ломает обход графа.
    const forwardKey = line.map((point) => `${point[0]},${point[1]}`).join(';')
    const reverseKey = [...line]
      .reverse()
      .map((point) => `${point[0]},${point[1]}`)
      .join(';')
    const lineKey = forwardKey <= reverseKey ? forwardKey : reverseKey
    if (seenLines.has(lineKey)) continue
    seenLines.add(lineKey)
    if (isClosedRing(line)) {
      rings.push(line)
      continue
    }
    const a = endpoints.add(line[0])
    const b = endpoints.add(line[line.length - 1])
    if (a === b) {
      const ring = line.map((point) => point.slice())
      ring[ring.length - 1] = ring[0]
      rings.push(ring)
      continue
    }
    rawEdges.push({ a, b, points: line })
  }

  if (rawEdges.length === 0) return rings

  const vertices = endpoints.vertices
  const edges: OpenContourEdge[] = rawEdges.map((edge) => ({ ...edge, active: true }))
  const degree = vertices.map(() => 0)
  const incident = vertices.map(() => [] as number[])

  for (let index = 0; index < edges.length; index += 1) {
    const edge = edges[index]
    degree[edge.a] += 1
    degree[edge.b] += 1
    incident[edge.a].push(index)
    incident[edge.b].push(index)
  }

  // Тупики и открытые цепочки не могут стать частью контура: снимаем их.
  const queue: number[] = []
  for (let vertex = 0; vertex < degree.length; vertex += 1) {
    if (degree[vertex] <= 1) queue.push(vertex)
  }
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const vertex = queue[cursor]
    if (degree[vertex] > 1) continue
    for (const edgeIndex of incident[vertex]) {
      const edge = edges[edgeIndex]
      if (!edge.active) continue
      edge.active = false
      const other = edge.a === vertex ? edge.b : edge.a
      degree[vertex] -= 1
      degree[other] -= 1
      if (degree[other] <= 1) queue.push(other)
    }
  }

  const halfEdges: (HalfEdge | null)[] = new Array(edges.length * 2).fill(null)
  const outgoing = vertices.map(() => [] as number[])

  for (let edgeIndex = 0; edgeIndex < edges.length; edgeIndex += 1) {
    const edge = edges[edgeIndex]
    if (!edge.active) continue
    const forward: HalfEdge = {
      id: edgeIndex * 2,
      edgeIndex,
      from: edge.a,
      to: edge.b,
      reverse: false,
    }
    const backward: HalfEdge = {
      id: edgeIndex * 2 + 1,
      edgeIndex,
      from: edge.b,
      to: edge.a,
      reverse: true,
    }
    halfEdges[forward.id] = forward
    halfEdges[backward.id] = backward
    outgoing[forward.from].push(forward.id)
    outgoing[backward.from].push(backward.id)
  }

  const positions = new Map<number, number>()
  for (let vertex = 0; vertex < outgoing.length; vertex += 1) {
    const list = outgoing[vertex]
    list.sort((leftId, rightId) => {
      const left = halfEdges[leftId] as HalfEdge
      const right = halfEdges[rightId] as HalfEdge
      return (
        readHalfEdgeAngle(left, edges[left.edgeIndex], vertices) -
        readHalfEdgeAngle(right, edges[right.edgeIndex], vertices)
      )
    })
    for (let index = 0; index < list.length; index += 1) {
      positions.set(list[index], index)
    }
  }

  const nextHalfEdge = (half: HalfEdge): HalfEdge | null => {
    const list = outgoing[half.to]
    if (list.length === 0) return null
    const twinPosition = positions.get(half.id ^ 1)
    if (twinPosition === undefined) return null
    const nextPosition = (twinPosition - 1 + list.length) % list.length
    return halfEdges[list[nextPosition]]
  }

  const visited = new Set<number>()
  for (const candidate of halfEdges) {
    if (!candidate || visited.has(candidate.id)) continue

    const points: LineCoordinates = []
    let current: HalfEdge | null = candidate
    while (current && !visited.has(current.id)) {
      visited.add(current.id)
      const edge = edges[current.edgeIndex]
      const oriented = current.reverse ? [...edge.points].reverse() : edge.points
      if (points.length === 0) {
        points.push(vertices[current.from].coordinate)
      }
      for (let index = 1; index < oriented.length - 1; index += 1) {
        points.push(oriented[index])
      }
      points.push(vertices[current.to].coordinate)
      current = nextHalfEdge(current)
    }

    if (points.length >= 4 && signedArea(points) > MIN_RING_AREA) {
      rings.push(points)
    }
  }

  return rings
}

const safeCall = <T>(action: () => T): T | null => {
  try {
    return action()
  } catch {
    return null
  }
}

/** Достаёт элементы коллекции geoObject'ов из разных форм модели НЯК. */
export const readCollectionItems = (collection: unknown): unknown[] => {
  if (Array.isArray(collection)) return collection
  if (!isRecord(collection)) return []

  const direct = safeCall(() => {
    const get = (collection as { get?: () => unknown }).get
    return typeof get === 'function' ? get.call(collection) : null
  })
  if (Array.isArray(direct)) return direct

  const nested = safeCall(() => {
    const getCurrent = (collection as { getCurrentGeoObjects?: () => unknown }).getCurrentGeoObjects
    if (typeof getCurrent === 'function') return getCurrent.call(collection)
    const getGeoObjects = (collection as { getGeoObjects?: () => unknown }).getGeoObjects
    if (typeof getGeoObjects === 'function') return getGeoObjects.call(collection)
    return null
  })
  if (nested && nested !== collection) return readCollectionItems(nested)

  return []
}

const readGeometryType = (geometry: GeometryLike): string | null => {
  if (typeof geometry.getType === 'function') {
    const type = safeCall(() => geometry.getType?.())
    if (typeof type === 'string' && type) return type
  }
  if (typeof geometry.isTypeOf === 'function') {
    for (const type of ['LineString', 'MultiLineString', 'Polygon', 'MultiPolygon']) {
      if (safeCall(() => geometry.isTypeOf?.(type)) === true) return type
    }
  }
  return null
}

const readLineStrings = (geometry: GeometryLike): LineCoordinates[] => {
  const type = readGeometryType(geometry)
  if (type === 'Polygon' || type === 'MultiPolygon' || type === 'Point' || type === 'MultiPoint') {
    return []
  }

  const coordinates = safeCall(() => geometry.getCoordinates?.())
  if (isLineCoordinates(coordinates)) {
    return type === null || type === 'LineString' || type === 'MultiLineString' ? [coordinates] : []
  }

  if (
    Array.isArray(coordinates) &&
    coordinates.length > 0 &&
    coordinates.every(isLineCoordinates) &&
    (type === 'MultiLineString' || type === null)
  ) {
    return coordinates
  }

  return []
}

const readRelationItems = (relation: unknown): unknown[] => {
  if (!isRecord(relation)) return []
  const typedRelation = relation as RelationLike
  const current = safeCall(() => typedRelation.getCurrentGeoObjects?.())
  if (current) return readCollectionItems(current)
  const all = safeCall(() => typedRelation.getGeoObjects?.())
  if (all) return readCollectionItems(all)
  return []
}

const readSlaves = (geoObject: GeoObjectLike): unknown[] => {
  const slaves = safeCall(() => geoObject.getSlaves?.())
  if (!isRecord(slaves)) return []

  const result: unknown[] = []
  const visitRelation = (relation: unknown): void => {
    result.push(...readRelationItems(relation))
  }

  const forEach = (slaves as { forEach?: (callback: (value: unknown) => void) => unknown }).forEach
  if (typeof forEach === 'function') {
    safeCall(() =>
      forEach.call(slaves, (relation: unknown) => {
        visitRelation(relation)
      }),
    )
    return result
  }

  const get = (slaves as { get?: () => unknown }).get
  if (typeof get === 'function') {
    const values = safeCall(() => get.call(slaves))
    if (Array.isArray(values)) {
      for (const relation of values) visitRelation(relation)
    } else if (isRecord(values)) {
      for (const relation of Object.values(values)) visitRelation(relation)
    }
  }

  return result
}

/**
 * Достаёт объекты связи по роли (`contourRoleId`): контуры объекта или его части.
 *
 * У выбранного объекта-контейнера дочерние контуры могут быть загружены не
 * полностью: у них есть только id и категория, а геометрия подгружается
 * редактором по запросу. Поэтому нужен прямой доступ к связи по роли.
 */
export const readSlaveObjectsByRole = (
  geoObject: unknown,
  roleId: string | null | undefined,
): unknown[] => {
  if (!isRecord(geoObject) || typeof roleId !== 'string' || !roleId) return []
  const typed = geoObject as {
    getSlavesByRole?: (role: string) => unknown
    getSlaves?: () => unknown
  }

  const direct = safeCall(() => typed.getSlavesByRole?.(roleId))
  if (direct) return readRelationItems(direct)

  const slaves = safeCall(() => typed.getSlaves?.())
  if (!isRecord(slaves)) return []
  const getByKey = (slaves as { getByKey?: (role: string) => unknown }).getByKey
  if (typeof getByKey !== 'function') return []
  const relation = safeCall(() => getByKey.call(slaves, roleId))
  return relation ? readRelationItems(relation) : []
}

/** Есть ли у объекта или его частей хоть одна линейная геометрия. */
export const hasLineGeometry = (root: unknown): boolean => {
  const visited = new Set<object>()
  const visit = (node: unknown, depth: number): boolean => {
    if (!isRecord(node) || visited.has(node) || depth > MAX_TRAVERSAL_DEPTH) return false
    visited.add(node)
    const typedNode = node as GeoObjectLike
    const geometry = safeCall(() => typedNode.getGeometry?.())
    if (isRecord(geometry) && readLineStrings(geometry as GeometryLike).length > 0) return true
    if (depth >= MAX_TRAVERSAL_DEPTH) return false
    for (const slave of readSlaves(typedNode)) {
      if (visit(slave, depth + 1)) return true
    }
    return false
  }
  return visit(root, 0)
}

export type CollectRingsOptions = {
  /** Вызывается для каждого встреченного объекта модели: по нему ставят слушатели. */
  onNode?: (node: object) => void
}

/**
 * Собирает замкнутые линейные кольца из объекта НЯК и всех его частей.
 *
 * Полигоны и точки пропускаются: у полигонов есть нативная заливка, а точки
 * заливать нечем. Открытые линии в результат не попадают.
 */
export const collectClosedRings = (
  roots: readonly unknown[],
  options: CollectRingsOptions = {},
): LineCoordinates[] => {
  const lines: LineCoordinates[] = []
  const visited = new Set<object>()
  const observed = new Set<object>()

  const notifyNode = (node: unknown): void => {
    if (!isRecord(node) || observed.has(node)) return
    observed.add(node)
    options.onNode?.(node)
  }

  const visit = (node: unknown, depth: number): void => {
    if (!isRecord(node) || visited.has(node) || depth > MAX_TRAVERSAL_DEPTH) return
    visited.add(node)
    notifyNode(node)

    const typedNode = node as GeoObjectLike
    const geometry = safeCall(() => typedNode.getGeometry?.())
    if (isRecord(geometry)) {
      notifyNode(geometry)
      lines.push(...readLineStrings(geometry as GeometryLike))
    }

    if (depth >= MAX_TRAVERSAL_DEPTH) return
    for (const slave of readSlaves(typedNode)) {
      visit(slave, depth + 1)
    }
  }

  for (const root of roots) visit(root, 0)
  return uniqueClosedRings(assembleClosedRings(lines))
}
