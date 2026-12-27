/**
 * Мост загрузки тайлов между MAIN-миром и фоновым скриптом.
 *
 * MAIN-мир просит изолированный мир скачать тайл, тот пересылает запрос в
 * background и возвращает data URL. Здесь запросы сопоставляются по id и
 * кэшируются, чтобы не скачивать один тайл повторно при перетаскивании.
 */

import type { LayersTileDataResponse } from '@/lib/layers/protocol'

export type TileDataRequester = (requestId: string, url: string) => void

type PendingTile = {
  url: string
  resolve: (dataUrl: string) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

const CACHE_LIMIT = 512
const REQUEST_TIMEOUT_MS = 20_000

let fallbackRequestCounter = 0

const createRequestId = (): string => {
  const cryptoApi = globalThis.crypto as Crypto | undefined
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `tile-${cryptoApi.randomUUID()}`
  }
  fallbackRequestCounter += 1
  return `tile-${Date.now().toString(36)}-${fallbackRequestCounter}`
}

export class TileDataBridge {
  private readonly pending = new Map<string, PendingTile>()
  private readonly cache = new Map<string, string>()

  constructor(private readonly requestTile: TileDataRequester) {}

  public load = (url: string): Promise<string> => {
    const cached = this.cache.get(url)
    if (cached !== undefined) {
      this.cache.delete(url)
      this.cache.set(url, cached)
      return Promise.resolve(cached)
    }
    const requestId = createRequestId()
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        reject(new Error('Тайл не загрузился вовремя'))
      }, REQUEST_TIMEOUT_MS)
      this.pending.set(requestId, { url, resolve, reject, timer })
      this.requestTile(requestId, url)
    })
  }

  public handleResponse(response: LayersTileDataResponse): void {
    const pending = this.pending.get(response.requestId)
    if (!pending) return
    this.pending.delete(response.requestId)
    clearTimeout(pending.timer)
    if (
      response.ok &&
      typeof response.dataUrl === 'string' &&
      response.dataUrl.startsWith('data:')
    ) {
      this.cache.set(pending.url, response.dataUrl)
      while (this.cache.size > CACHE_LIMIT) {
        const oldest = this.cache.keys().next().value
        if (oldest === undefined) break
        this.cache.delete(oldest)
      }
      pending.resolve(response.dataUrl)
      return
    }
    pending.reject(new Error('Тайл не загрузился'))
  }

  public destroy(): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(new Error('Мост тайлов остановлен'))
    }
    this.pending.clear()
    this.cache.clear()
  }
}
