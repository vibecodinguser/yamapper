import { afterEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import {
  buildUploadDedupeKey,
  requestEnqueueUploadJob,
  requestUploadQueueState,
} from '@/lib/upload/queue_client'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('upload_queue_client: сообщения фоновой очереди', () => {
  it('строит ключ дедупликации из даты и состава файлов', () => {
    const first = new File(['one'], 'first.geojson', { lastModified: 10 })
    const second = new File(['two'], 'second.geojson', { lastModified: 20 })

    expect(buildUploadDedupeKey('2026-12-27', [first, second])).toBe(
      '2026-12-27|first.geojson:3:10,second.geojson:3:20',
    )
    expect(buildUploadDedupeKey('2026-12-27', [first])).not.toBe(
      buildUploadDedupeKey('2026-12-27', [second]),
    )
  })

  it('возвращает null при недоступности фона и состояние очереди при ответе', async () => {
    const sendMessage = vi
      .spyOn(browser.runtime, 'sendMessage')
      .mockRejectedValueOnce(new Error('фон недоступен'))
      .mockResolvedValueOnce({ ok: true, active: null, lastResult: null } as never)

    expect(await requestUploadQueueState()).toBeNull()
    expect(await requestUploadQueueState()).toEqual({ active: null, lastResult: null })
    expect(sendMessage).toHaveBeenCalledTimes(2)
  })

  it('сообщает об ошибке, если задание не удалось поставить в очередь', async () => {
    vi.spyOn(browser.runtime, 'sendMessage').mockRejectedValueOnce(new Error('нет связи'))

    const response = await requestEnqueueUploadJob({
      jobId: 'job-1',
      rawDate: '2026-12-27',
      dedupeKey: 'k',
      fileNames: ['a.geojson'],
      locale: 'ru',
    })

    expect(response).toEqual({ ok: false })
  })
})
