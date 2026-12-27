import { describe, expect, it } from 'vitest'
import { NOTES_MANIFEST_VERSION, type NotesManifest } from '@/lib/notes/model/manifest'
import type { GeometryShard } from '@/lib/notes/model/shards'
import { createNoopNotesCache } from '@/lib/notes/storage/cache'
import { importNotes } from '@/lib/notes/storage/import_repository'
import type { NotesRemote } from '@/lib/notes/storage/remote'
import { sampleGroup, sampleNote } from '@/tests/unit/notes_panel/list_props'

const createMemoryRemote = () => {
  const files = new Map<string, unknown>()
  const writes: string[] = []
  const remote: NotesRemote = {
    readManifest: async () => (files.get('manifest') as NotesManifest | undefined) ?? null,
    writeManifest: async (manifest) => {
      files.set('manifest', manifest)
      writes.push('manifest')
    },
    readShard: async (shardId) =>
      (files.get(`shard:${shardId}`) as GeometryShard | undefined) ?? null,
    writeShard: async (shardId, shard) => {
      files.set(`shard:${shardId}`, shard)
      writes.push(`shard:${shardId}`)
    },
    readIcon: async () => null,
    writeIcon: async () => {},
  }
  return { remote, files, writes }
}

const ports = (remote: NotesRemote) => ({ remote, cache: createNoopNotesCache() })

const point = (coords: [number, number] = [37, 55]) => ({ kind: 'Point' as const, coords })

const manifestWith = (
  notes: NotesManifest['notes'],
  groups: NotesManifest['groups'] = [],
  deletedNotes: NotesManifest['deletedNotes'] = [],
) => ({
  version: NOTES_MANIFEST_VERSION,
  updatedAt: '2026-01-01T00:00:00.000Z',
  groups,
  notes,
  deletedNotes,
})

describe('пакетный импорт заметок', () => {
  it('добавляет группы, заметки и геометрию одной записью манифеста', async () => {
    const { remote, files, writes } = createMemoryRemote()
    files.set('manifest', manifestWith([]))

    const group = sampleGroup({ id: 'group-1', name: 'Мосты' })
    const note = sampleNote({
      id: 'note-1',
      date: '14-11-2026',
      groupId: 'group-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })

    await importNotes({
      ports: ports(remote),
      groups: [group],
      notes: [{ note, geometry: point() }],
    })

    const saved = files.get('manifest') as NotesManifest
    expect(saved.groups.map((item) => item.id)).toEqual(['group-1'])
    expect(saved.notes.map((item) => item.id)).toEqual(['note-1'])
    expect(saved.notes[0]?.groupId).toBe('group-1')
    expect((files.get('shard:2026-11') as GeometryShard).notes).toEqual({
      'note-1': point(),
    })
    expect(writes.filter((write) => write === 'manifest')).toHaveLength(1)
    expect(writes.filter((write) => write === 'shard:2026-11')).toHaveLength(1)
  })

  it('занятый id не перезаписывает существующую заметку, а получает новый', async () => {
    const { remote, files } = createMemoryRemote()
    const existing = sampleNote({ id: 'note-1', name: 'Старая' })
    files.set('manifest', manifestWith([existing], [], []))
    files.set('shard:2026-11', { version: 1, updatedAt: 'x', notes: { 'note-1': point() } })

    await importNotes({
      ports: ports(remote),
      groups: [],
      notes: [
        {
          note: sampleNote({
            id: 'note-1',
            name: 'Импортированная',
            date: '14-11-2026',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          }),
          geometry: point([38, 56]),
        },
      ],
    })

    const saved = files.get('manifest') as NotesManifest
    expect(saved.notes).toHaveLength(2)
    const original = saved.notes.find((note) => note.id === 'note-1')
    expect(original?.name).toBe('Старая')
    const imported = saved.notes.find((note) => note.id !== 'note-1')
    expect(imported?.name).toBe('Импортированная')
    const shard = files.get('shard:2026-11') as GeometryShard
    expect(shard.notes['note-1']).toEqual(point())
    expect(shard.notes[imported?.id ?? '']).toEqual(point([38, 56]))
  })

  it('id удалённой заметки тоже не воскрешается импортом', async () => {
    const { remote, files } = createMemoryRemote()
    const deletedAt = new Date().toISOString()
    files.set('manifest', manifestWith([], [], [{ id: 'note-1', deletedAt }]))

    await importNotes({
      ports: ports(remote),
      groups: [],
      notes: [
        {
          note: sampleNote({ id: 'note-1', date: '14-11-2026' }),
          geometry: point(),
        },
      ],
    })

    const saved = files.get('manifest') as NotesManifest
    expect(saved.deletedNotes).toEqual([{ id: 'note-1', deletedAt }])
    expect(saved.notes).toHaveLength(1)
    expect(saved.notes[0]?.id).not.toBe('note-1')
  })

  it('существующая группа не дублируется, висячая ссылка на группу сбрасывается', async () => {
    const { remote, files } = createMemoryRemote()
    files.set('manifest', manifestWith([], [sampleGroup({ id: 'group-1', name: 'Старая' })]))

    await importNotes({
      ports: ports(remote),
      groups: [sampleGroup({ id: 'group-1', name: 'Новая' })],
      notes: [
        {
          note: sampleNote({ id: 'a', date: '14-11-2026', groupId: 'missing' }),
          geometry: point(),
        },
        {
          note: sampleNote({ id: 'b', date: '14-11-2026', groupId: 'group-1' }),
          geometry: point(),
        },
      ],
    })

    const saved = files.get('manifest') as NotesManifest
    expect(saved.groups).toHaveLength(1)
    expect(saved.groups[0]?.name).toBe('Старая')
    expect(saved.notes.find((note) => note.id === 'a')?.groupId).toBeNull()
    expect(saved.notes.find((note) => note.id === 'b')?.groupId).toBe('group-1')
  })
})
