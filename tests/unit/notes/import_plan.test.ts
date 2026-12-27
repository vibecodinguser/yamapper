import { describe, expect, it } from 'vitest'
import { NOTES_MANIFEST_VERSION, type NotesManifest } from '@/lib/notes/model/manifest'
import { createDefaultStyle } from '@/lib/notes/model/style_resolution'
import type { ImportCandidate, ParsedNotesFile } from '@/lib/notes/transfer'
import { planNotesImport } from '@/lib/notes/transfer'
import { sampleGroup, sampleNote } from '@/tests/unit/notes_panel/list_props'

const candidate = (overrides: Partial<ImportCandidate> = {}): ImportCandidate => ({
  key: 'item-1',
  sourceId: 'note-1',
  kind: 'Point',
  name: 'Точка',
  description: '',
  date: '14-11-2026',
  icon: null,
  showLabel: false,
  style: createDefaultStyle('Point'),
  geometry: { kind: 'Point', coords: [37.6, 55.7] },
  groupId: null,
  groupName: null,
  ...overrides,
})

const file = (overrides: Partial<ParsedNotesFile> = {}): ParsedNotesFile => ({
  format: 'geojson',
  groups: [],
  items: [candidate()],
  warnings: [],
  ...overrides,
})

const snapshot = (
  notes: NotesManifest['notes'] = [],
  groups: NotesManifest['groups'] = [],
  deletedNotes: NotesManifest['deletedNotes'] = [],
) => ({
  manifest: {
    version: NOTES_MANIFEST_VERSION,
    updatedAt: '2026-01-01T00:00:00.000Z',
    groups,
    notes,
    deletedNotes,
  },
})

const options = (selectedKeys?: ReadonlySet<string>) => {
  let counter = 0
  return {
    now: '2026-01-01T00:00:00.000Z',
    today: '01-01-2026',
    selectedKeys,
    newId: () => `new-${++counter}`,
  }
}

describe('план импорта заметок', () => {
  it('свободный id сохраняется', () => {
    const plan = planNotesImport({
      file: file(),
      snapshot: snapshot(),
      ...options(),
    })

    expect(plan.notes[0]?.note.id).toBe('note-1')
    expect(plan.report.noteIdConflicts).toBe(0)
    expect(plan.conflictsByKey).toEqual({})
  })

  it('занятый id получает новый и попадает в отчёт, а не перезаписывает заметку', () => {
    const plan = planNotesImport({
      file: file(),
      snapshot: snapshot([sampleNote({ id: 'note-1', name: 'Старая' })]),
      ...options(),
    })

    expect(plan.notes[0]?.note.id).toBe('new-1')
    expect(plan.notes[0]?.note.name).toBe('Точка')
    expect(plan.report.noteIdConflicts).toBe(1)
    expect(plan.conflictsByKey).toEqual({ 'item-1': true })
  })

  it('надгробие удалённой заметки тоже считается занятым id', () => {
    const plan = planNotesImport({
      file: file(),
      snapshot: snapshot([], [], [{ id: 'note-1', deletedAt: '2026-01-01T00:00:00.000Z' }]),
      ...options(),
    })

    expect(plan.notes[0]?.note.id).toBe('new-1')
    expect(plan.report.noteIdConflicts).toBe(1)
  })

  it('одинаковые id внутри файла не создают дубль молча', () => {
    const plan = planNotesImport({
      file: file({
        items: [
          candidate({ key: 'a', sourceId: 'same' }),
          candidate({ key: 'b', sourceId: 'same' }),
        ],
      }),
      snapshot: snapshot(),
      ...options(),
    })

    expect(plan.notes.map((item) => item.note.id)).toEqual(['same', 'new-1'])
    expect(plan.report.noteIdConflicts).toBe(1)
    expect(plan.conflictsByKey).toEqual({ b: true })
  })

  it('группа находится по id или имени и не дублируется', () => {
    const existingGroup = sampleGroup({ id: 'group-1', name: 'Мосты' })
    const plan = planNotesImport({
      file: file({
        groups: [
          { id: 'group-1', name: 'Мосты', color: '#1a8cff', order: 0 },
          { id: 'group-2', name: 'Мосты', color: '#1a8cff', order: 1 },
          { id: null, name: 'Новая', color: '#ff8c42', order: 2 },
        ],
        items: [
          candidate({ key: 'a', groupId: 'group-1', groupName: 'Мосты' }),
          candidate({ key: 'b', groupId: 'group-2', groupName: 'Мосты' }),
          candidate({ key: 'c', groupId: null, groupName: 'Новая' }),
        ],
      }),
      snapshot: snapshot([], [existingGroup]),
      ...options(),
    })

    expect(plan.groups).toHaveLength(1)
    expect(plan.groups[0]).toMatchObject({
      id: 'new-1',
      name: 'Новая',
      color: '#ff8c42',
      order: 2,
    })
    expect(plan.notes.map((item) => item.note.groupId)).toEqual(['group-1', 'group-1', 'new-1'])
    expect(plan.report.groupsCreated).toBe(1)
    expect(plan.report.groupsReused).toBe(1)
  })

  it('выбор подмножества создаёт только нужные заметки и группы', () => {
    const plan = planNotesImport({
      file: file({
        groups: [{ id: 'group-1', name: 'Мосты', color: '#1a8cff', order: 0 }],
        items: [
          candidate({ key: 'a', sourceId: 'a', groupId: 'group-1', groupName: 'Мосты' }),
          candidate({ key: 'b', sourceId: 'b', groupId: 'group-2', groupName: 'Новая' }),
        ],
      }),
      snapshot: snapshot(),
      ...options(new Set(['a'])),
    })

    expect(plan.notes.map((item) => item.note.id)).toEqual(['a'])
    expect(plan.notes[0]?.note.groupId).toBe('group-1')
    expect(plan.groups.map((group) => group.id)).toEqual(['group-1'])
    expect(plan.report.selected).toBe(1)
  })

  it('неизвестная группа без имени превращается в корень', () => {
    const plan = planNotesImport({
      file: file({
        items: [candidate({ groupId: 'missing-group', groupName: null })],
      }),
      snapshot: snapshot(),
      ...options(),
    })

    expect(plan.notes[0]?.note.groupId).toBeNull()
    expect(plan.groups).toEqual([])
  })
})
