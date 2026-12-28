import { beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import {
  BUILTIN_NAKARTE_PRESETS,
  getStoredNakartePresetsDirty,
  getStoredNakartePresetsState,
  saveStoredNakartePresets,
  saveStoredNakartePresetsState,
} from '@/lib/go_to_split_view/preferences'
import {
  type NakarteLayerPreset,
  SPLIT_PRESETS_FILE_VERSION,
  type SplitPresetsDiskFile,
} from '@/lib/go_to_split_view/presets_file'
import {
  SPLIT_PRESETS_LOAD_ACTION,
  SPLIT_PRESETS_SAVE_ACTION,
} from '@/lib/go_to_split_view/presets_protocol'
import { syncNakartePresetsWithDisk } from '@/lib/go_to_split_view/presets_sync'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'

type DiskFile = SplitPresetsDiskFile

const preset = (id: string, name = 'Набор', settings = 'l=Otm/Y'): NakarteLayerPreset => ({
  id,
  name,
  settings,
})

const diskFile = (presets: NakarteLayerPreset[], updatedAt: number): DiskFile => ({
  version: SPLIT_PRESETS_FILE_VERSION,
  updatedAt,
  presets,
})

/**
 * Подменяет background: отвечает на загрузку файла и запоминает сохранения.
 */
const mockDisk = (
  loadResponse: { ok: true; file: DiskFile | null } | { ok: false; error: string } | Error,
) => {
  const sent: Array<Record<string, unknown>> = []
  const sendMessage = vi.spyOn(browser.runtime, 'sendMessage')
  sendMessage.mockImplementation((async (message: unknown) => {
    const record = message as Record<string, unknown>
    sent.push(record)
    if (record.action === SPLIT_PRESETS_LOAD_ACTION) {
      if (loadResponse instanceof Error) throw loadResponse
      return loadResponse
    }
    if (record.action === SPLIT_PRESETS_SAVE_ACTION) return { ok: true }
    return undefined
  }) as never)

  const saves = () => sent.filter((message) => message.action === SPLIT_PRESETS_SAVE_ACTION)
  return { sent, saves }
}

const userIds = (presets: readonly NakarteLayerPreset[]): string[] =>
  presets.filter((item) => !item.builtIn).map((item) => item.id)

describe('синхронизация пресетов раздельного вида с Яндекс.Диском', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
    vi.restoreAllMocks()
  })

  it('выгружает локальные пресеты, если файла на Диске ещё нет', async () => {
    await saveStoredNakartePresetsState({ presets: [preset('user-1')], updatedAt: 100 })
    const { saves } = mockDisk({ ok: true, file: null })

    const result = await syncNakartePresetsWithDisk()

    expect(userIds(result)).toEqual(['user-1'])
    expect(result.slice(0, BUILTIN_NAKARTE_PRESETS.length)).toEqual([...BUILTIN_NAKARTE_PRESETS])
    expect(saves()).toHaveLength(1)
    expect(saves()[0]?.presets).toEqual([preset('user-1')])
    expect(saves()[0]?.updatedAt).toBe(100)
  })

  it('назначает метку времени старым локальным пресетам при первой выгрузке', async () => {
    await saveStoredNakartePresetsState({ presets: [preset('user-1')], updatedAt: 0 })
    const { saves } = mockDisk({ ok: true, file: null })

    await syncNakartePresetsWithDisk()

    expect(saves()).toHaveLength(1)
    expect(saves()[0]?.updatedAt).toBeGreaterThan(0)
    expect((await getStoredNakartePresetsState()).updatedAt).toBeGreaterThan(0)
  })

  it('заменяет локальные пресеты более свежим файлом с Диска', async () => {
    await saveStoredNakartePresetsState({ presets: [preset('local')], updatedAt: 100 })
    const { saves } = mockDisk({
      ok: true,
      file: diskFile([preset('disk')], 200),
    })

    const result = await syncNakartePresetsWithDisk()

    expect(userIds(result)).toEqual(['disk'])
    expect(await getStoredNakartePresetsState()).toEqual({
      presets: [preset('disk')],
      updatedAt: 200,
    })
    expect(saves()).toHaveLength(0)
  })

  it('выгружает более свежие локальные пресеты, не перезаписывая их старым файлом', async () => {
    await saveStoredNakartePresetsState({ presets: [preset('local')], updatedAt: 300 })
    const { saves } = mockDisk({
      ok: true,
      file: diskFile([preset('disk')], 200),
    })

    const result = await syncNakartePresetsWithDisk()

    expect(userIds(result)).toEqual(['local'])
    expect(saves()).toHaveLength(1)
    expect(saves()[0]?.presets).toEqual([preset('local')])
    expect(saves()[0]?.updatedAt).toBe(300)
  })

  it('не затирает правку, сделанную во время загрузки файла с Диска', async () => {
    await saveStoredNakartePresetsState({ presets: [preset('old')], updatedAt: 100 })
    const sent: Array<Record<string, unknown>> = []
    vi.spyOn(browser.runtime, 'sendMessage').mockImplementation((async (message: unknown) => {
      const record = message as Record<string, unknown>
      sent.push(record)
      if (record.action === SPLIT_PRESETS_LOAD_ACTION) {
        // Пользователь сохранил пресет, пока шёл запрос к Диску.
        await saveStoredNakartePresetsState({ presets: [preset('fresh')], updatedAt: 400 })
        return { ok: true, file: diskFile([preset('disk')], 200) }
      }
      return { ok: true }
    }) as never)

    const result = await syncNakartePresetsWithDisk()

    expect(userIds(result)).toEqual(['fresh'])
    expect(await getStoredNakartePresetsState()).toEqual({
      presets: [preset('fresh')],
      updatedAt: 400,
    })
    const save = sent.find((message) => message.action === SPLIT_PRESETS_SAVE_ACTION)
    expect(save?.presets).toEqual([preset('fresh')])
  })

  it('оставляет локальные пресеты при отказе доступа или ошибке сети', async () => {
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    await saveStoredNakartePresetsState({ presets: [preset('local')], updatedAt: 100 })
    const { saves } = mockDisk({ ok: false, error: 'AUTH_REQUIRED' })

    const denied = await syncNakartePresetsWithDisk()
    expect(userIds(denied)).toEqual(['local'])
    expect(saves()).toHaveLength(0)

    const failed = mockDisk(new Error('network down'))
    const result = await syncNakartePresetsWithDisk()
    expect(userIds(result)).toEqual(['local'])
    expect(failed.saves()).toHaveLength(0)
  })

  it('выгружает локальные пресеты, если метка совпала, а содержимое разное', async () => {
    await saveStoredNakartePresetsState({ presets: [preset('local')], updatedAt: 100 })
    const { saves } = mockDisk({
      ok: true,
      file: diskFile([preset('disk')], 100),
    })

    const result = await syncNakartePresetsWithDisk()

    expect(userIds(result)).toEqual(['local'])
    expect(saves()).toHaveLength(1)
    expect(saves()[0]?.updatedAt).toBeGreaterThan(100)
  })

  it('отправляет на Диск удаление двух пресетов из шести', async () => {
    const six = ['u0', 'u1', 'u2', 'u3', 'u4', 'u5'].map((id) => preset(id))
    await saveStoredNakartePresetsState({ presets: six, updatedAt: 100 })
    let disk = diskFile(six, 100)
    vi.spyOn(browser.runtime, 'sendMessage').mockImplementation((async (message: unknown) => {
      const record = message as Record<string, unknown>
      if (record.action === SPLIT_PRESETS_LOAD_ACTION) return { ok: true, file: disk }
      if (record.action === SPLIT_PRESETS_SAVE_ACTION) {
        disk = diskFile(record.presets as NakarteLayerPreset[], record.updatedAt as number)
        return { ok: true }
      }
      return undefined
    }) as never)

    await saveStoredNakartePresets(six.slice(1))
    await syncNakartePresetsWithDisk()
    await saveStoredNakartePresets(six.slice(2))
    await syncNakartePresetsWithDisk()

    expect(disk.presets.map((item) => item.id)).toEqual(['u2', 'u3', 'u4', 'u5'])
    expect(disk.updatedAt).toBeGreaterThan(100)
    expect(await getStoredNakartePresetsDirty()).toBe(false)
  })

  it('не затирает локальное удаление файлом с меткой из будущего', async () => {
    const six = ['u0', 'u1', 'u2', 'u3', 'u4', 'u5'].map((id) => preset(id))
    const future = Date.now() + 3_600_000
    await saveStoredNakartePresetsState({ presets: six, updatedAt: 100 })
    await saveStoredNakartePresets(six.slice(2))
    const { saves } = mockDisk({ ok: true, file: diskFile(six, future) })

    const result = await syncNakartePresetsWithDisk()

    expect(userIds(result)).toEqual(['u2', 'u3', 'u4', 'u5'])
    expect(saves()).toHaveLength(1)
    expect(saves()[0]?.updatedAt).toBeGreaterThan(future)
    expect(await getStoredNakartePresetsDirty()).toBe(false)
  })

  it('повторяет выгрузку после ошибки сохранения на Диск', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const six = ['u0', 'u1', 'u2', 'u3', 'u4', 'u5'].map((id) => preset(id))
    await saveStoredNakartePresetsState({ presets: six, updatedAt: 100 })
    await saveStoredNakartePresets(six.slice(2))

    let failSave = true
    const saves: Array<Record<string, unknown>> = []
    vi.spyOn(browser.runtime, 'sendMessage').mockImplementation((async (message: unknown) => {
      const record = message as Record<string, unknown>
      if (record.action === SPLIT_PRESETS_LOAD_ACTION) {
        return { ok: true, file: diskFile(six, 100) }
      }
      if (record.action === SPLIT_PRESETS_SAVE_ACTION) {
        saves.push(record)
        return failSave ? { ok: false, error: 'AUTH_REQUIRED' } : { ok: true }
      }
      return undefined
    }) as never)

    const first = await syncNakartePresetsWithDisk()
    expect(userIds(first)).toEqual(['u2', 'u3', 'u4', 'u5'])
    expect(saves).toHaveLength(1)
    expect(await getStoredNakartePresetsDirty()).toBe(true)
    expect(console.warn).toHaveBeenCalled()

    failSave = false
    const second = await syncNakartePresetsWithDisk()
    expect(userIds(second)).toEqual(['u2', 'u3', 'u4', 'u5'])
    expect(saves).toHaveLength(2)
    expect(saves[1]?.presets).toEqual(six.slice(2))
    expect(await getStoredNakartePresetsDirty()).toBe(false)
  })
})
