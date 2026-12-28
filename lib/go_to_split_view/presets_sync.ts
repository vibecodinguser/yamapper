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
  getStoredNakartePresetsDirty,
  getStoredNakartePresetsState,
  type StoredNakartePresetsState,
  saveStoredNakartePresetsState,
  setStoredNakartePresetsDirty,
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

const pushToDisk = async (state: StoredNakartePresetsState): Promise<boolean> => {
  const file = createSplitPresetsFile({ presets: state.presets, updatedAt: state.updatedAt })
  if (!file) return false
  const response = await requestDisk<SplitPresetsSaveResponse>({
    action: SPLIT_PRESETS_SAVE_ACTION,
    presets: file.presets,
    updatedAt: file.updatedAt,
  })
  if (!response?.ok) {
    console.warn('[yamapper] split presets save failed:', response?.error ?? 'нет ответа')
    return false
  }
  return true
}

const markSynced = async (pushed: StoredNakartePresetsState, ok: boolean): Promise<void> => {
  if (!ok) {
    await setStoredNakartePresetsDirty(true)
    return
  }
  // Пока шла загрузка, пользователь мог изменить пресеты ещё раз: тогда флаг
  // остаётся поднятым, и следующий вызов очереди отправит свежую копию.
  const latest = await getStoredNakartePresetsState()
  if (latest.updatedAt === pushed.updatedAt && presetsEqual(latest.presets, pushed.presets)) {
    await setStoredNakartePresetsDirty(false)
  }
}

const syncOnce = async (): Promise<NakarteLayerPreset[]> => {
  const response = await requestDisk<SplitPresetsLoadResponse>({
    action: SPLIT_PRESETS_LOAD_ACTION,
  })
  if (!response?.ok) {
    const latest = await getStoredNakartePresetsState()
    return toAllPresets(latest.presets)
  }

  // Пока шёл запрос к Диску, пользователь мог сохранить или удалить пресет:
  // читаем локальное состояние заново, чтобы не затереть свежую правку.
  const local = await getStoredNakartePresetsState()
  const dirty = await getStoredNakartePresetsDirty()
  const disk = response.file

  if (!disk) {
    if (!dirty && local.presets.length === 0) return toAllPresets([])
    const next: StoredNakartePresetsState = {
      presets: local.presets,
      updatedAt: local.updatedAt || Date.now(),
    }
    if (next.updatedAt !== local.updatedAt) {
      await saveStoredNakartePresetsState(next, true)
    }
    const ok = await pushToDisk(next)
    await markSynced(next, ok)
    return toAllPresets(next.presets)
  }

  if (dirty) {
    // Неподтверждённая локальная правка (сохранение или удаление) важнее
    // метки с Диска: часы устройств могут расходиться, а пользователь уже
    // видел результат. Метку поднимаем выше дискового файла, чтобы его не
    // вернула синхронизация на другом устройстве.
    if (presetsEqual(local.presets, disk.presets)) {
      await setStoredNakartePresetsDirty(false)
      return toAllPresets(local.presets)
    }
    const next: StoredNakartePresetsState = {
      presets: local.presets,
      updatedAt: Math.max(Date.now(), local.updatedAt, disk.updatedAt + 1),
    }
    if (next.updatedAt !== local.updatedAt) {
      await saveStoredNakartePresetsState(next, true)
    }
    const ok = await pushToDisk(next)
    await markSynced(next, ok)
    return toAllPresets(next.presets)
  }

  if (disk.updatedAt > local.updatedAt) {
    // Пока шёл запрос, локальные пресеты могли изменить ещё раз: не затираем
    // свежую правку старой копией с Диска, следующий вызов очереди сведёт их.
    const latest = await getStoredNakartePresetsState()
    const latestDirty = await getStoredNakartePresetsDirty()
    if (
      latestDirty ||
      latest.updatedAt !== local.updatedAt ||
      !presetsEqual(latest.presets, local.presets)
    ) {
      return toAllPresets(latest.presets)
    }
    const next: StoredNakartePresetsState = {
      presets: disk.presets,
      updatedAt: disk.updatedAt,
    }
    await saveStoredNakartePresetsState(next, false)
    return toAllPresets(next.presets)
  }

  if (local.updatedAt > disk.updatedAt) {
    const ok = await pushToDisk(local)
    await markSynced(local, ok)
    return toAllPresets(local.presets)
  }

  if (!presetsEqual(local.presets, disk.presets)) {
    const next: StoredNakartePresetsState = {
      presets: local.presets,
      updatedAt: Math.max(Date.now(), local.updatedAt + 1, disk.updatedAt + 1),
    }
    await saveStoredNakartePresetsState(next, true)
    const ok = await pushToDisk(next)
    await markSynced(next, ok)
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
