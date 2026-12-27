/**
 * Хранилище геометрии локальных слоёв в IndexedDB.
 *
 * Метаданные лежат в `browser.storage.local`, а координаты могут быть
 * тяжёлыми, поэтому для них отдельная база. В тестах без IndexedDB
 * используется память — поведение то же, только без переживания перезапуска.
 */

import type { LayerGeometry } from './model'

type StoredGeometryRecord = {
  geometry: LayerGeometry
  byteSize: number
  savedAt: number
}

export type LayerGeometryInfo = {
  id: string
  byteSize: number
}

const IDB_NAME = 'yamapper-layers'
const IDB_VERSION = 1
const IDB_STORE = 'geometry'

const memoryGeometry = new Map<string, StoredGeometryRecord>()
let databasePromise: Promise<IDBDatabase | null> | null = null

const openDatabase = (): Promise<IDBDatabase | null> => {
  if (databasePromise) return databasePromise
  if (typeof indexedDB === 'undefined') {
    databasePromise = Promise.resolve(null)
    return databasePromise
  }
  databasePromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE)
        }
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => {
        databasePromise = null
        resolve(null)
      }
      request.onblocked = () => {
        databasePromise = null
        resolve(null)
      }
    } catch {
      resolve(null)
    }
  })
  return databasePromise
}

const runRequest = async <T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<{ ok: true; value: T | undefined } | { ok: false; error: unknown }> => {
  const db = await openDatabase()
  if (!db) return { ok: true, value: undefined }
  return new Promise((resolve) => {
    let result: T | undefined
    let settled = false
    const finish = (
      outcome: { ok: true; value: T | undefined } | { ok: false; error: unknown },
    ) => {
      if (settled) return
      settled = true
      resolve(outcome)
    }
    try {
      const transaction = db.transaction(IDB_STORE, mode)
      const request = action(transaction.objectStore(IDB_STORE))
      request.onsuccess = () => {
        result = request.result
      }
      request.onerror = () => finish({ ok: false, error: request.error ?? new Error('IndexedDB') })
      transaction.oncomplete = () => finish({ ok: true, value: result })
      transaction.onerror = () =>
        finish({ ok: false, error: transaction.error ?? new Error('IndexedDB') })
      transaction.onabort = () =>
        finish({ ok: false, error: transaction.error ?? new Error('IndexedDB прерван') })
    } catch (error: unknown) {
      finish({ ok: false, error })
    }
  })
}

const isGeometry = (value: unknown): value is LayerGeometry => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return Array.isArray(record.points) && Array.isArray(record.paths)
}

const isRecord = (value: unknown): value is StoredGeometryRecord => {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return isGeometry(record.geometry) && typeof record.byteSize === 'number'
}

export const estimateGeometryBytes = (geometry: LayerGeometry): number => {
  // Приблизительная оценка размера координат: 16 байт на пару чисел плюс
  // служебные поля. Точность достаточна для лимита хранилища.
  let vertices = geometry.points.length
  for (const path of geometry.paths) vertices += path.coords.length
  return vertices * 16 + (geometry.points.length + geometry.paths.length) * 64
}

export const saveLayerGeometry = async (
  layerId: string,
  geometry: LayerGeometry,
): Promise<number> => {
  const record: StoredGeometryRecord = {
    geometry,
    byteSize: estimateGeometryBytes(geometry),
    savedAt: Date.now(),
  }
  const db = await openDatabase()
  if (db) {
    const outcome = await runRequest<IDBValidKey>('readwrite', (store) =>
      store.put(record, layerId),
    )
    if (!outcome.ok) {
      throw outcome.error instanceof Error
        ? outcome.error
        : new Error('Не удалось сохранить геометрию слоя')
    }
    if (outcome.value === null || outcome.value === undefined) {
      const probe = await runRequest<IDBValidKey>('readonly', (store) => store.get(layerId))
      if (!probe.ok || probe.value === undefined) {
        throw new Error('Не удалось сохранить геометрию слоя')
      }
    }
  }
  memoryGeometry.set(layerId, record)
  return record.byteSize
}

export const loadLayerGeometry = async (layerId: string): Promise<LayerGeometry | null> => {
  const db = await openDatabase()
  if (db) {
    const outcome = await runRequest<unknown>('readonly', (store) => store.get(layerId))
    if (outcome.ok && isRecord(outcome.value)) return outcome.value.geometry
    if (!outcome.ok) return null
  }
  const fromMemory = memoryGeometry.get(layerId)
  return fromMemory?.geometry ?? null
}

export const deleteLayerGeometry = async (layerId: string): Promise<void> => {
  memoryGeometry.delete(layerId)
  const db = await openDatabase()
  if (!db) return
  await runRequest<undefined>('readwrite', (store) => store.delete(layerId))
}

export const listLayerGeometryInfo = async (): Promise<LayerGeometryInfo[]> => {
  const db = await openDatabase()
  if (!db) {
    return Array.from(memoryGeometry.entries()).map(([id, record]) => ({
      id,
      byteSize: record.byteSize,
    }))
  }
  const keysOutcome = await runRequest<IDBValidKey[]>('readonly', (store) => store.getAllKeys())
  if (!keysOutcome.ok || !Array.isArray(keysOutcome.value)) return []
  const info: LayerGeometryInfo[] = []
  for (const key of keysOutcome.value) {
    if (typeof key !== 'string') continue
    const recordOutcome = await runRequest<unknown>('readonly', (store) => store.get(key))
    if (recordOutcome.ok && isRecord(recordOutcome.value)) {
      info.push({ id: key, byteSize: recordOutcome.value.byteSize })
    }
  }
  return info
}

export const getStoredLocalLayerIds = async (): Promise<Set<string>> => {
  const info = await listLayerGeometryInfo()
  return new Set(info.map((entry) => entry.id))
}

export const getTotalLayerGeometryBytes = async (): Promise<number> => {
  const info = await listLayerGeometryInfo()
  return info.reduce((sum, entry) => sum + entry.byteSize, 0)
}

/** Сбрасывает память между тестами; IndexedDB не трогает. */
export const resetLayerGeometryMemoryForTests = (): void => {
  memoryGeometry.clear()
}
