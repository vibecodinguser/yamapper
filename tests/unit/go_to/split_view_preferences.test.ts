import { beforeEach, describe, expect, it } from 'vitest'
import { sanitizeNakarteSettings } from '@/lib/go_to_map_sync'
import {
  BUILTIN_NAKARTE_PRESETS,
  createUserNakartePreset,
  findMatchingNakartePreset,
  getStoredNakartePresets,
  getStoredNakartePresetsDirty,
  getStoredNakartePresetsState,
  getStoredSplitViewPreferences,
  saveStoredLayoutMode,
  saveStoredNakartePresets,
  saveStoredNakartePresetsState,
  saveStoredSplitPosition,
  saveStoredSyncMode,
} from '@/lib/go_to_split_view/preferences'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'

describe('настройки раздельного вида', () => {
  beforeEach(async () => {
    await resetBrowserMocks()
  })

  it('возвращает умолчания, пока настройки не сохранены', async () => {
    expect(await getStoredSplitViewPreferences()).toEqual({
      syncMode: 'full',
      layout: 'split',
      splitPosition: 50,
    })
  })

  it('сохраняет и читает режим, раскладку и позицию шторки', async () => {
    await saveStoredSyncMode('center')
    await saveStoredLayoutMode('overlay')
    await saveStoredSplitPosition(73)

    expect(await getStoredSplitViewPreferences()).toEqual({
      syncMode: 'center',
      layout: 'overlay',
      splitPosition: 73,
    })
  })

  it('ограничивает позицию шторки при сохранении', async () => {
    await saveStoredSplitPosition(200)
    expect((await getStoredSplitViewPreferences()).splitPosition).toBe(100)
  })

  it('санитизирует настройки hash, отбрасывая m= и опасные значения', () => {
    expect(sanitizeNakarteSettings('#m=10/55/37&l=Otm/Y&n=track')).toBe('l=Otm/Y&n=track')
    expect(sanitizeNakarteSettings('m=10/55/37&javascript:alert(1)&l=Y')).toBe('l=Y')
    expect(sanitizeNakarteSettings('l=Y&bad param')).toBe('l=Y')
    expect(sanitizeNakarteSettings('')).toBe('')
  })

  it('добавляет встроенные пресеты и сохраняет только пользовательские', async () => {
    await saveStoredNakartePresets([
      ...BUILTIN_NAKARTE_PRESETS,
      { id: 'user-1', name: 'Мой набор', settings: 'l=Otm/Y' },
    ])

    const presets = await getStoredNakartePresets()
    expect(presets.filter((preset) => preset.builtIn)).toHaveLength(BUILTIN_NAKARTE_PRESETS.length)
    expect(presets.find((preset) => preset.id === 'user-1')?.name).toBe('Мой набор')
  })

  it('создаёт уникальный пользовательский пресет и ищет совпадение по настройкам', () => {
    const first = createUserNakartePreset(BUILTIN_NAKARTE_PRESETS, 'Набор 1', '#m=1/2/3&l=Otm/Y')
    expect(first?.settings).toBe('l=Otm/Y')
    expect(first?.builtIn).toBeUndefined()

    const second = createUserNakartePreset(
      [...BUILTIN_NAKARTE_PRESETS, ...(first ? [first] : [])],
      'Набор 2',
      'l=Y',
    )
    expect(second?.id).not.toBe(first?.id)

    const presets = [...BUILTIN_NAKARTE_PRESETS, ...(first ? [first] : [])]
    expect(findMatchingNakartePreset(presets, 'l=Otm/Y')?.id).toBe(first?.id)
    expect(findMatchingNakartePreset(presets, 'l=Q')).toBeNull()
  })

  it('поднимает метку выше прежней и помечает локальные пресеты несинхронизированными', async () => {
    const future = Date.now() + 10_000
    await saveStoredNakartePresetsState({ presets: [], updatedAt: future })
    await saveStoredNakartePresets([{ id: 'user-1', name: 'Набор', settings: 'l=Y' }])

    const state = await getStoredNakartePresetsState()
    expect(state.updatedAt).toBeGreaterThan(future)
    expect(await getStoredNakartePresetsDirty()).toBe(true)
  })
})
