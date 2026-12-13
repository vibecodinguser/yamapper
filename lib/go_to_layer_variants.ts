/**
 * Выбранные слои сервисов, у которых есть варианты (Google Maps, Google Earth).
 *
 * Живёт в `storage.local`: настройку меняет попап в content script, поэтому
 * синхронизация между устройствами не нужна. Хранится один объект
 * `{ [имя службы]: ключ варианта }`; неизвестные службы и ключи отбрасываются.
 */
import { browser } from 'wxt/browser'
import { getGoToSourceVariantKeys } from '@/lib/go_to_sources'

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
