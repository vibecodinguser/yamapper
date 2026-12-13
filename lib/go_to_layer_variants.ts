/**
 * Выбранные слои сервисов, у которых есть варианты подложки: Google Maps,
 * Google Earth, Here Maps, Bing Maps, Mapillary и Strava.
 *
 * Живёт в `storage.local`: настройку меняет попап в content script, поэтому
 * синхронизация между устройствами не нужна. Хранится один объект
 * `{ [имя службы]: ключ варианта }`; неизвестные службы и ключи отбрасываются.
 *
 * Здесь же — состояние в памяти вкладки: клик по пункту меню обязан открывать
 * ссылку синхронно, поэтому читать хранилище в обработчике нельзя.
 */
import { browser } from 'wxt/browser'
import {
  GO_TO_SOURCES,
  getGoToSourceVariantKeys,
  LAYER_SATELLITE_VARIANT,
} from '@/lib/go_to_sources'

export const LAYER_VARIANTS_STORAGE_KEY = 'go_to_layer_variants'

export type LayerVariantsState = Record<string, string>

const isLayerVariantValue = (sourceName: string, value: unknown): value is string =>
  typeof value === 'string' && getGoToSourceVariantKeys(sourceName).includes(value)

/** Приводит произвольное значение из хранилища к состоянию выбранных слоёв. */
export const normalizeLayerVariants = (raw: unknown): LayerVariantsState => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}

  const state: LayerVariantsState = {}
  for (const [sourceName, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isLayerVariantValue(sourceName, value)) state[sourceName] = value
  }
  return state
}

const layerVariantsEqual = (a: LayerVariantsState, b: LayerVariantsState): boolean => {
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  return aKeys.every((key) => a[key] === b[key])
}

/** Выбранные слои всех служб. */
export const readLayerVariants = async (): Promise<LayerVariantsState> => {
  const stored = await browser.storage.local.get(LAYER_VARIANTS_STORAGE_KEY)
  return normalizeLayerVariants(stored[LAYER_VARIANTS_STORAGE_KEY])
}

/** Запоминает слой одной службы, не задевая выбор остальных. */
export const setLayerVariant = async (sourceName: string, variant: string): Promise<void> => {
  const current = await readLayerVariants()
  const next: LayerVariantsState = { ...current, [sourceName]: variant }
  await browser.storage.local.set({ [LAYER_VARIANTS_STORAGE_KEY]: next })
}

/** Состояние вкладки: обновляется синхронно, хранилище — вслед за ним. */
let currentLayerVariants: LayerVariantsState = {}

/** Принимает состояние из хранилища. `true` — если выбор изменился. */
export const applyLayerVariants = (value: unknown): boolean => {
  const next = normalizeLayerVariants(value)
  if (layerVariantsEqual(next, currentLayerVariants)) return false
  currentLayerVariants = next
  return true
}

/** Загружает сохранённые слои на старте жизненного цикла. */
export const loadLayerVariants = async (): Promise<LayerVariantsState> => {
  currentLayerVariants = await readLayerVariants()
  return currentLayerVariants
}

/**
 * Активный слой службы: сохранённый выбор, иначе слой по умолчанию.
 * У служб без вариантов подложки слоя нет — возвращается `undefined`.
 */
export const getActiveLayerVariant = (sourceName: string): string | undefined => {
  const source = GO_TO_SOURCES[sourceName]
  if (!source?.variants) return undefined

  const stored = currentLayerVariants[sourceName]
  if (stored && stored in source.variants) return stored

  // Слой по умолчанию у всех служб — спутник. Явный `defaultVariant` главнее,
  // но если его забыли, всё равно откатываемся к спутнику, а не к первому
  // ключу вариантов: порядок ключей может начаться со схемы.
  if (source.defaultVariant) return source.defaultVariant
  if (LAYER_SATELLITE_VARIANT in source.variants) return LAYER_SATELLITE_VARIANT
  return getGoToSourceVariantKeys(sourceName)[0]
}

/**
 * Запоминает выбор слоя: сразу в памяти вкладки, затем в хранилище.
 * Память обновляется синхронно, чтобы следующий клик по пункту меню взял
 * новый слой, не дожидаясь записи.
 */
export const selectLayerVariant = (sourceName: string, variant: string): void => {
  currentLayerVariants = { ...currentLayerVariants, [sourceName]: variant }
  setLayerVariant(sourceName, variant).catch((error: unknown) => {
    console.warn('[yamapper] layer variant save failed:', error)
  })
}
