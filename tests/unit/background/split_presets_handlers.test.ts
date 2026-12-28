import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as diskAccessModule from '@/lib/background/disk_access'
import {
  handleSplitPresetsLoad,
  handleSplitPresetsSave,
} from '@/lib/background/split_presets_handlers'
import { ProcessingError } from '@/lib/errors'
import {
  SPLIT_PRESETS_DISK_PATH,
  SPLIT_PRESETS_FILE_VERSION,
} from '@/lib/go_to_split_view/presets_file'
import {
  SPLIT_PRESETS_LOAD_ACTION,
  SPLIT_PRESETS_SAVE_ACTION,
} from '@/lib/go_to_split_view/presets_protocol'
import type { RuntimeMessageSender } from '@/lib/message_auth'
import { AUTH_REQUIRED, PERMISSION_REQUIRED } from '@/lib/notes/storage/errors'
import * as yandexAuthModule from '@/lib/yandex/auth'
import * as diskFilesModule from '@/lib/yandex/disk_files'
import { EXTENSION_ID, getURL } from '@/tests/setup/browser_mock'

const contentSender = (): RuntimeMessageSender => ({
  id: EXTENSION_ID,
  tab: { url: 'https://n.maps.yandex.ru/#!/?z=16' },
})

const runHandler = async (
  handler: typeof handleSplitPresetsLoad,
  message: Record<string, unknown>,
  sender: RuntimeMessageSender = contentSender(),
): Promise<unknown> => {
  const sendResponse = vi.fn()
  handler(message, sender, sendResponse)
  await vi.waitFor(() => expect(sendResponse).toHaveBeenCalled())
  return sendResponse.mock.calls[0]?.[0]
}

const mockAccess = (result: diskAccessModule.DiskAccessResult) => {
  vi.spyOn(diskAccessModule, 'resolveDiskAccess').mockResolvedValue(result)
  vi.spyOn(yandexAuthModule, 'renewStoredAuthIfDue').mockResolvedValue(undefined)
}

const ACCESS_OK: diskAccessModule.DiskAccessResult = {
  ok: true,
  token: 'test-token',
  userId: '123',
}

describe('background: пресеты раздельного вида на Яндекс.Диске', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('отклоняет запросы от недоверенных отправителей', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const access = vi.spyOn(diskAccessModule, 'resolveDiskAccess')
    const sender: RuntimeMessageSender = {
      id: 'foreign-extension',
      tab: { url: 'https://example.com/' },
    }

    const load = await runHandler(
      handleSplitPresetsLoad,
      { action: SPLIT_PRESETS_LOAD_ACTION },
      sender,
    )
    const save = await runHandler(
      handleSplitPresetsSave,
      { action: SPLIT_PRESETS_SAVE_ACTION, presets: [], updatedAt: 100 },
      sender,
    )

    expect(load).toEqual({ ok: false, error: 'ACCESS_DENIED' })
    expect(save).toEqual({ ok: false, error: 'ACCESS_DENIED' })
    expect(access).not.toHaveBeenCalled()
  })

  it('принимает запросы из панели расширения', async () => {
    mockAccess(ACCESS_OK)
    vi.spyOn(diskFilesModule, 'downloadDiskText').mockResolvedValue(null)

    const response = await runHandler(
      handleSplitPresetsLoad,
      { action: SPLIT_PRESETS_LOAD_ACTION },
      { id: EXTENSION_ID, url: getURL('/panel.html') },
    )

    expect(response).toEqual({ ok: true, file: null })
  })

  it('возвращает причину отказа доступа', async () => {
    mockAccess({ ok: false, error: PERMISSION_REQUIRED })
    const download = vi.spyOn(diskFilesModule, 'downloadDiskText')

    const response = await runHandler(handleSplitPresetsLoad, {
      action: SPLIT_PRESETS_LOAD_ACTION,
    })

    expect(response).toEqual({ ok: false, error: PERMISSION_REQUIRED })
    expect(download).not.toHaveBeenCalled()
  })

  it('читает и санитизирует файл пресетов с Диска', async () => {
    mockAccess(ACCESS_OK)
    const download = vi.spyOn(diskFilesModule, 'downloadDiskText').mockResolvedValue(
      JSON.stringify({
        version: SPLIT_PRESETS_FILE_VERSION,
        updatedAt: 1767000000000,
        presets: [
          {
            id: 'user-1',
            name: ' Набор ',
            settings: '#m=10/55/37&l=Otm/Y&javascript:alert(1)',
          },
          { id: 'builtin-map', name: 'Карта', settings: 'l=Y', builtIn: true },
          { id: 'bad', name: 'Без настроек', settings: 'm=10/55/37' },
        ],
      }),
    )

    const response = await runHandler(handleSplitPresetsLoad, {
      action: SPLIT_PRESETS_LOAD_ACTION,
    })

    expect(download).toHaveBeenCalledWith({
      logicalPath: SPLIT_PRESETS_DISK_PATH,
      token: 'test-token',
    })
    expect(response).toEqual({
      ok: true,
      file: {
        version: SPLIT_PRESETS_FILE_VERSION,
        updatedAt: 1767000000000,
        presets: [{ id: 'user-1', name: 'Набор', settings: 'l=Otm/Y' }],
      },
    })
  })

  it('считает битый файл отсутствующим, чтобы локальная копия его перезаписала', async () => {
    mockAccess(ACCESS_OK)
    vi.spyOn(diskFilesModule, 'downloadDiskText').mockResolvedValue('не json')
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    const response = await runHandler(handleSplitPresetsLoad, {
      action: SPLIT_PRESETS_LOAD_ACTION,
    })

    expect(response).toEqual({ ok: true, file: null })
  })

  it('передаёт AUTH_REQUIRED при протухшем токене', async () => {
    mockAccess(ACCESS_OK)
    vi.spyOn(diskFilesModule, 'downloadDiskText').mockRejectedValue(
      new ProcessingError(AUTH_REQUIRED, 'expired'),
    )

    const response = await runHandler(handleSplitPresetsLoad, {
      action: SPLIT_PRESETS_LOAD_ACTION,
    })

    expect(response).toEqual({ ok: false, error: AUTH_REQUIRED })
  })

  it('сохраняет санитизированные пользовательские пресеты в JSON на Диске', async () => {
    mockAccess(ACCESS_OK)
    const upload = vi.spyOn(diskFilesModule, 'uploadDiskFile').mockResolvedValue(undefined)

    const response = await runHandler(handleSplitPresetsSave, {
      action: SPLIT_PRESETS_SAVE_ACTION,
      updatedAt: 1767000000000,
      presets: [
        { id: 'user-1', name: 'Набор', settings: '#l=Otm/Y&javascript:alert(1)' },
        { id: 'builtin-map', name: 'Карта', settings: 'l=Y', builtIn: true },
        { id: 'user-2', name: '', settings: 'l=Y' },
      ],
    })

    expect(response).toEqual({ ok: true })
    expect(upload).toHaveBeenCalledWith({
      logicalPath: SPLIT_PRESETS_DISK_PATH,
      token: 'test-token',
      contentType: 'application/json',
      body: JSON.stringify(
        {
          version: SPLIT_PRESETS_FILE_VERSION,
          updatedAt: 1767000000000,
          presets: [{ id: 'user-1', name: 'Набор', settings: 'l=Otm/Y' }],
        },
        null,
        2,
      ),
    })
  })

  it('отвергает сохранение без валидных пресетов или метки времени', async () => {
    mockAccess(ACCESS_OK)
    const upload = vi.spyOn(diskFilesModule, 'uploadDiskFile')

    const invalidPresets = await runHandler(handleSplitPresetsSave, {
      action: SPLIT_PRESETS_SAVE_ACTION,
      updatedAt: 100,
      presets: 'нет',
    })
    const invalidTime = await runHandler(handleSplitPresetsSave, {
      action: SPLIT_PRESETS_SAVE_ACTION,
      updatedAt: 0,
      presets: [],
    })

    expect(invalidPresets).toEqual({ ok: false, error: 'INVALID_PRESETS' })
    expect(invalidTime).toEqual({ ok: false, error: 'INVALID_PRESETS' })
    expect(upload).not.toHaveBeenCalled()
  })

  it('возвращает причину отказа доступа при сохранении', async () => {
    mockAccess({ ok: false, error: AUTH_REQUIRED })
    const upload = vi.spyOn(diskFilesModule, 'uploadDiskFile')

    const response = await runHandler(handleSplitPresetsSave, {
      action: SPLIT_PRESETS_SAVE_ACTION,
      updatedAt: 100,
      presets: [{ id: 'user-1', name: 'Набор', settings: 'l=Y' }],
    })

    expect(response).toEqual({ ok: false, error: AUTH_REQUIRED })
    expect(upload).not.toHaveBeenCalled()
  })
})
