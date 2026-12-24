/**
 * Настройки заливки выделения замкнутых линейных объектов.
 *
 * Объекты «Растительность», «Рельеф», «Водоём» и «Административное деление»
 * хранятся в Народной карте как замкнутые линии. В редакторе они выделяются
 * только контуром, поэтому расширение рисует полупрозрачную заливку поверх
 * карты. Здесь — чистые данные и правила: категории, цвета по умолчанию,
 * нормализация настроек и определение категории по id объекта.
 */

export const SELECTION_FILL_STORAGE_KEY = 'selectionFillSettings'

/** Глобальная переменная страницы: по ней MAIN-скрипт и тесты видят настройки. */
export const SELECTION_FILL_WINDOW_KEY = '__NMAP_SELECTION_FILL__'

declare global {
  interface Window {
    [SELECTION_FILL_WINDOW_KEY]?: SelectionFillSettings
  }
}

/** Фиксированная прозрачность заливки: под ней должна читаться карта. */
export const SELECTION_FILL_OPACITY = 0.25

export type SelectionFillCategoryId = 'vegetation' | 'relief' | 'hydro' | 'admin'

export type SelectionFillCategory = {
  id: SelectionFillCategoryId
  /** Префикс id категорий Народной карты: `ad`, `ad_fc`, `ad_el` и т. п. */
  prefix: string
}

export const SELECTION_FILL_CATEGORIES: readonly SelectionFillCategory[] = [
  { id: 'vegetation', prefix: 'vegetation' },
  { id: 'relief', prefix: 'relief' },
  { id: 'hydro', prefix: 'hydro' },
  { id: 'admin', prefix: 'ad' },
]

export type SelectionFillSettings = {
  enabled: boolean
  color: string
}

/** Один цвет заливки для всех четырёх типов объектов. */
export const DEFAULT_SELECTION_FILL_COLOR = '#2e9d4f'

export const createDefaultSelectionFillSettings = (): SelectionFillSettings => ({
  enabled: false,
  color: DEFAULT_SELECTION_FILL_COLOR,
})

/** Нормализует hex-цвет (RGB / RRGGBB, с # или без) или возвращает null. */
export const normalizeSelectionFillColor = (value: string): string | null => {
  const trimmed = value.trim().replace(/^#/, '')
  if (!trimmed) return null

  const hexMatch = trimmed.match(/^([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
  if (!hexMatch) return null

  const hex = hexMatch[1]
  if (hex.length === 3) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toLowerCase()
  }

  return `#${hex.toLowerCase()}`
}

/** Значение для текстового поля ввода: без `#`, как у цвета обводки. */
export const toSelectionFillColorInputValue = (raw?: string | null): string =>
  (raw ?? '').trim().replace(/^#/, '')

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * Приводит произвольное значение из хранилища к полным настройкам.
 *
 * Старые сохранения хранили четыре цвета (`colors`). При переходе на один цвет
 * берём первый корректный из них, а если его нет — значение по умолчанию.
 */
export const normalizeSelectionFillSettings = (raw: unknown): SelectionFillSettings => {
  const record = isRecord(raw) ? raw : {}
  let color = typeof record.color === 'string' ? normalizeSelectionFillColor(record.color) : null

  if (!color && isRecord(record.colors)) {
    for (const category of SELECTION_FILL_CATEGORIES) {
      const value = record.colors[category.id]
      if (typeof value !== 'string') continue
      const normalized = normalizeSelectionFillColor(value)
      if (!normalized) continue
      color = normalized
      break
    }
  }

  return {
    enabled: typeof record.enabled === 'boolean' ? record.enabled : false,
    color: color ?? DEFAULT_SELECTION_FILL_COLOR,
  }
}

export const isSameSelectionFillSettings = (
  left: SelectionFillSettings,
  right: SelectionFillSettings,
): boolean => left.enabled === right.enabled && left.color === right.color

/**
 * Находит категорию заливки по id объекта Народной карты.
 *
 * Сравниваем по границе префикса: `ad_fc` относится к АТД, а `addr` — уже
 * адреса и к заливке отношения не имеет.
 */
export const resolveSelectionFillCategory = (
  categoryId: string | null | undefined,
): SelectionFillCategory | null => {
  if (typeof categoryId !== 'string') return null
  const normalized = categoryId.trim().toLowerCase()
  if (!normalized) return null

  return (
    SELECTION_FILL_CATEGORIES.find(
      (category) => normalized === category.prefix || normalized.startsWith(`${category.prefix}_`),
    ) ?? null
  )
}

/** Переводит `#rrggbb` в rgba с заданной прозрачностью. */
export const selectionFillRgba = (color: string, opacity = SELECTION_FILL_OPACITY): string => {
  const normalized = normalizeSelectionFillColor(color) ?? '#000000'
  const red = Number.parseInt(normalized.slice(1, 3), 16)
  const green = Number.parseInt(normalized.slice(3, 5), 16)
  const blue = Number.parseInt(normalized.slice(5, 7), 16)
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`
}
