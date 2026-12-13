import type { PolygonSnapTarget } from '@/lib/tracing/types'

/**
 * Полигоны нативного Блокнота как цели штатной трассировки.
 *
 * Редактор рисует объекты Блокнота сам, но штатная трассировка ищет цели только
 * среди объектов своей категории — загруженные полигоны в неё не попадают.
 * Поэтому расширение отдаёт их трассировщику отдельно: контуры идут в адаптер
 * временными кандидатами, ничего не меняя в модели сохранения НЯК.
 *
 * Геометрию берём не с Яндекс.Диска, а у сервиса трекера самого редактора:
 * это ровно те объекты, которые он нарисовал, без входа в Диск и без догадок
 * о формате папок.
 */

type Coordinate = [number, number]

const isCoordinate = (value: unknown): value is Coordinate =>
  Array.isArray(value) && Number.isFinite(value[0]) && Number.isFinite(value[1])

const countUniqueCoordinates = (coordinates: Coordinate[]): number =>
  new Set(coordinates.map(([longitude, latitude]) => `${longitude}:${latitude}`)).size

/**
 * Кольцо полигона из пути Блокнота.
 *
 * Замкнутость — единственный доступный признак площадного объекта: в формате
 * Блокнота у пути нет типа. Открытые линии (GPX-трек, дорога) отбрасываются,
 * иначе трассировка тянула бы контур через всю карту, замыкая трек на себе.
 */
export const normalizeNotebookRing = (value: unknown): Coordinate[] | null => {
  if (!Array.isArray(value)) return null

  const coordinates = value.filter(isCoordinate).map(([longitude, latitude]) => {
    return [longitude, latitude] as Coordinate
  })
  if (coordinates.length < 4) return null

  const first = coordinates[0]
  const last = coordinates[coordinates.length - 1]
  if (first[0] !== last[0] || first[1] !== last[1]) return null
  if (countUniqueCoordinates(coordinates.slice(0, -1)) < 3) return null

  return coordinates
}

/** Все замкнутые кольца записи Блокнота как цели трассировки. */
export const createNotebookSnapTargets = (
  source: { paths?: unknown } | null | undefined,
): PolygonSnapTarget[] => {
  if (!source || typeof source.paths !== 'object' || source.paths === null) return []

  const targets: PolygonSnapTarget[] = []
  for (const [pathId, rawCoordinates] of Object.entries(source.paths)) {
    const coordinates = normalizeNotebookRing(rawCoordinates)
    if (coordinates) {
      targets.push({ id: pathId, coordinates })
    }
  }
  return targets
}

/**
 * Дата активной записи Блокнота в нативном интерфейсе.
 *
 * Настройки слоя «Мой блокнот» держат выбранную запись в селекте трека:
 * «Заметки от 13.12.2026». Элемент существует в документе и когда попап
 * закрыт, поэтому дату можно читать, не открывая интерфейс.
 */
export const readNotebookDateText = (root: ParentNode): string | null => {
  const selectors = [
    '.nk-tracker-settings-view__track-selector .nk-button__text',
    '.nk-tracker-settings-view__track-selector',
  ] as const
  const datePattern = /(\d{2})[./-](\d{2})[./-](\d{4})/

  for (const selector of selectors) {
    for (const element of root.querySelectorAll(selector)) {
      const match = (element.textContent ?? '').match(datePattern)
      if (match) return match[0]
    }
  }
  return null
}

/** Имя записи в сервисе трекера: та же дата в формате `YYYY-MM-DD`. */
export const readNotebookTargetDateIso = (root: ParentNode): string | null => {
  const text = readNotebookDateText(root)
  if (!text) return null

  const match = /^(\d{2})[./-](\d{2})[./-](\d{4})$/.exec(text)
  if (!match) return null

  const [, day, month, year] = match
  const iso = `${year}-${month}-${day}`
  const parsed = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return null
  if (
    parsed.getFullYear() !== Number(year) ||
    parsed.getMonth() + 1 !== Number(month) ||
    parsed.getDate() !== Number(day)
  ) {
    return null
  }
  return iso
}

/**
 * Включён ли слой «Мой блокнот».
 *
 * Пока слой выключен, редактор не рисует полигоны Блокнота. Притягиваться к
 * невидимым контурам нельзя: пользователь не видит, к чему прилипает.
 * Если список слоёв ещё не отрисован, считаем слой доступным — дату в этом
 * состоянии всё равно не прочитать.
 */
export const isNotebookLayerVisible = (root: ParentNode): boolean => {
  const layer = root.querySelector('.nk-map-layers-control-view__layer_id_tracker')
  return layer ? layer.classList.contains('nk-menu-item_checked') : true
}
