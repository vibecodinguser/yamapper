import { describe, expect, it } from 'vitest'
import { parseImportNotesRequest } from '@/lib/notes/application/requests'
import { sampleGroup, sampleNote } from '@/tests/unit/notes_panel/list_props'

const point = { kind: 'Point' as const, coords: [37.6, 55.7] as [number, number] }

describe('разбор запроса импорта заметок', () => {
  it('принимает заметки с геометрией и группы', () => {
    const parsed = parseImportNotesRequest({
      notes: [{ note: sampleNote(), geometry: point }],
      groups: [sampleGroup()],
    })

    expect(parsed.ok).toBe(true)
    if (parsed.ok) {
      expect(parsed.value.notes[0]?.note.id).toBe('note-1')
      expect(parsed.value.groups[0]?.id).toBe('group-1')
    }
  })

  it('отклоняет битые заметки, геометрию и группы', () => {
    expect(
      parseImportNotesRequest({
        notes: [{ note: { id: 'broken' }, geometry: point }],
        groups: [],
      }),
    ).toEqual({ ok: false, error: 'INVALID_PAYLOAD' })

    expect(
      parseImportNotesRequest({
        notes: [{ note: sampleNote(), geometry: { kind: 'Line', coords: [] } }],
        groups: [],
      }),
    ).toEqual({ ok: false, error: 'INVALID_PAYLOAD' })

    expect(
      parseImportNotesRequest({
        notes: [],
        groups: [{ id: '', name: 'Без id' }],
      }),
    ).toEqual({ ok: false, error: 'INVALID_PAYLOAD' })
  })

  it('отклоняет пустой пакет и неверные поля верхнего уровня', () => {
    expect(parseImportNotesRequest({ notes: [], groups: [] })).toEqual({
      ok: false,
      error: 'INVALID_PAYLOAD',
    })
    expect(parseImportNotesRequest({ notes: 'nope', groups: [] })).toEqual({
      ok: false,
      error: 'INVALID_PAYLOAD',
    })
  })
})
