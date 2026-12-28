import { describe, expect, it } from 'vitest'
import {
  createSplitPresetsFile,
  parseSplitPresetsFile,
  SPLIT_PRESETS_FILE_VERSION,
  sanitizeUserPresets,
  serializeSplitPresetsFile,
} from '@/lib/go_to_split_view/presets_file'

describe('файл пресетов раздельного вида на Диске', () => {
  it('санитизирует пресеты и отбрасывает встроенные, битые и дубли', () => {
    const presets = sanitizeUserPresets([
      { id: 'builtin-map', name: 'Карта', settings: 'l=Y', builtIn: true },
      { id: 'user-1', name: '  Мой набор  ', settings: '#m=10/55/37&l=Otm/Y&javascript:alert(1)' },
      { id: 'user-1', name: 'Дубль', settings: 'l=Y' },
      { id: 'user-2', name: '', settings: 'l=Y' },
      { id: 'user-3', name: 'Без настроек', settings: 'm=10/55/37' },
      null,
    ])

    expect(presets).toEqual([{ id: 'user-1', name: 'Мой набор', settings: 'l=Otm/Y' }])
  })

  it('собирает файл только с валидной меткой времени', () => {
    const file = createSplitPresetsFile({
      presets: [{ id: 'user-1', name: 'Набор', settings: 'l=Y' }],
      updatedAt: 1767000000000,
    })
    expect(file).toEqual({
      version: SPLIT_PRESETS_FILE_VERSION,
      updatedAt: 1767000000000,
      presets: [{ id: 'user-1', name: 'Набор', settings: 'l=Y' }],
    })

    expect(createSplitPresetsFile({ presets: [], updatedAt: 0 })).toBeNull()
    expect(createSplitPresetsFile({ presets: 'нет', updatedAt: 100 })).toBeNull()
  })

  it('читает сериализованный файл и отвергает битый или чужой формат', () => {
    const file = {
      version: SPLIT_PRESETS_FILE_VERSION,
      updatedAt: 1767000000000,
      presets: [{ id: 'user-1', name: 'Набор', settings: 'l=Y' }],
    }
    expect(parseSplitPresetsFile(serializeSplitPresetsFile(file))).toEqual(file)
    expect(parseSplitPresetsFile('не json')).toBeNull()
    expect(parseSplitPresetsFile(JSON.stringify({ ...file, version: 2 }))).toBeNull()
    expect(parseSplitPresetsFile(JSON.stringify({ ...file, presets: null }))).toBeNull()
    expect(parseSplitPresetsFile(JSON.stringify({ ...file, updatedAt: 0 }))).toBeNull()
  })
})
