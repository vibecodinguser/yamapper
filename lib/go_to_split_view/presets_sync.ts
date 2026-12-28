/**
 * Синхронизация пользовательских пресетов слоёв Nakarte с Яндекс.Диском.
 *
 * Локальная копия в `browser.storage.local` остаётся рабочей: без входа,
 * разрешений или сети панель показывает и сохраняет пресеты локально.
 * Диск — общая копия между устройствами. Конфликты решаются по метке
 * `updatedAt`: более новая копия перезаписывает старую.
 */
import { browser } from 'wxt/browser'
import {
  BUILTIN_NAKARTE_PRESETS,
  getStoredNakartePresetsState,
  type StoredNakartePresetsState,
  saveStoredNakartePresetsState,
} from '@/lib/go_to_split_view/preferences'
import {
  createSplitPresetsFile,
  type NakarteLayerPreset,
} from '@/lib/go_to_split_view/presets_file'
import {
  SPLIT_PRESETS_LOAD_ACTION,
  SPLIT_PRESETS_SAVE_ACTION,
  type SplitPresetsLoadResponse,
  type SplitPresetsSaveResponse,
} from '@/lib/go_to_split_view/presets_protocol'

const toAllPresets = (userPresets: readonly NakarteLayerPreset[]): NakarteLayerPreset[] => [
  ...BUILTIN_NAKARTE_PRESETS,
  ...userPresets,
]

const presetsEqual = (
  a: readonly NakarteLayerPreset[],
  b: readonly NakarteLayerPreset[],
): boolean => JSON.stringify(a) === JSON.stringify(b)

const requestDisk = async <T extends { ok: boolean }>(
  message: Record<string, unknown>,
): Promise<T | null> => {
  try {
    const response = (await browser.runtime.sendMessage(message)) as T | undefined
    return response ?? null
  } catch (error: unknown) {
    console.debug('[yamapper] split presets disk request failed:', error)
    return null
  }
}

const pushToDisk = async (state: StoredNakartePresetsState): Promise<void> => {
  const file = createSplitPresetsFile({ presets: state.presets, updatedAt: state.updatedAt })
  if (!file) return
  await requestDisk<SplitPresetsSaveResponse>({
    action: SPLIT_PRESETS_SAVE_ACTION,
    presets: file.presets,
    updatedAt: file.updatedAt,
  })
}

const syncOnce = async (): Promise<NakarteLayerPreset[]> => {
  const localBefore = await getStoredNakartePresetsState()
  const response = await requestDisk<SplitPresetsLoadResponse>({
    action: SPLIT_PRESETS_LOAD_ACTION,
  })
  if (!response?.ok) return toAllPresets(localBefore.presets)

  // Пока шёл запрос к Диску, пользователь мог сохранить или удалить пресет:
  // читаем локальное состояние заново, чтобы не затереть свежую правку.
  const local = await getStoredNakartePresetsState()
  const disk = response.file

  if (!disk) {
    if (local.presets.length === 0) return toAllPresets([])
    const next: StoredNakartePresetsState = {
      presets: local.presets,
      updatedAt: local.updatedAt || Date.now(),
    }
    if (next.updatedAt !== local.updatedAt) await saveStoredNakartePresetsState(next)
    await pushToDisk(next)
    return toAllPresets(next.presets)
  }

  if (disk.updatedAt > local.updatedAt) {
    const next: StoredNakartePresetsState = {
      presets: disk.presets,
      updatedAt: disk.updatedAt,
    }
    await saveStoredNakartePresetsState(next)
    return toAllPresets(next.presets)
  }

  if (local.updatedAt > disk.updatedAt) {
    await pushToDisk(local)
    return toAllPresets(local.presets)
  }

  if (!presetsEqual(local.presets, disk.presets)) {
    const next: StoredNakartePresetsState = {
      presets: local.presets,
      updatedAt: Date.now(),
    }
    await saveStoredNakartePresetsState(next)
    await pushToDisk(next)
    return toAllPresets(next.presets)
  }

  return toAllPresets(local.presets)
}

let syncQueue: Promise<void> = Promise.resolve()

/**
 * Сводит локальные пресеты с файлом на Диске и возвращает полный список
 * (вместе со встроенными). Вызовы выполняются последовательно.
 */
export const syncNakartePresetsWithDisk = (): Promise<NakarteLayerPreset[]> => {
  const run = syncQueue.then(syncOnce, syncOnce)
  syncQueue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}
