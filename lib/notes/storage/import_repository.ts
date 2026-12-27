import { createEmptyManifest, mergeManifests } from '../model/manifest'
import { type GeometryShard, setShardGeometry, shardIdForDate } from '../model/shards'
import type { Note, NoteGeometry, NoteGroup } from '../model/types'
import type { NotesPatch } from '../protocol'
import { enqueueNotesWrite } from './write_queue'
import { type NotesPorts, readShard, writeManifest, writeShard } from './writes'

/**
 * Пакетный импорт заметок и групп.
 *
 * Одна запись манифеста и по одной записи на затронутый шард — как у массовых
 * действий. Конфликты id разрешаются здесь ещё раз, уже по свежему манифесту
 * с Диска: пока пользователь смотрел предпросмотр, заметку мог создать другое
 * устройство, и перезаписывать её нельзя. Занятый id получает новую заметку с
 * новым id, а существующая остаётся нетронутой.
 */

const isValidTimestamp = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value))

const importNotesNow = async ({
  ports,
  notes,
  groups,
}: {
  ports: NotesPorts
  notes: ReadonlyArray<{ note: Note; geometry: NoteGeometry }>
  groups: readonly NoteGroup[]
}): Promise<NotesPatch> => {
  const remoteManifest = (await ports.remote.readManifest()) ?? createEmptyManifest()
  const timestamp = new Date().toISOString()

  const knownGroupIds = new Set(remoteManifest.groups.map((group) => group.id))
  const newGroups: NoteGroup[] = []
  for (const group of groups) {
    if (knownGroupIds.has(group.id)) continue
    const stamped: NoteGroup = {
      ...group,
      createdAt: isValidTimestamp(group.createdAt) ? group.createdAt : timestamp,
      updatedAt: timestamp,
    }
    newGroups.push(stamped)
    knownGroupIds.add(stamped.id)
  }

  const usedNoteIds = new Set<string>()
  for (const note of remoteManifest.notes) usedNoteIds.add(note.id)
  for (const tombstone of remoteManifest.deletedNotes ?? []) usedNoteIds.add(tombstone.id)

  const byShard = new Map<string, Array<{ note: Note; geometry: NoteGeometry }>>()
  const accepted: Note[] = []

  for (const item of notes) {
    const shardId = shardIdForDate(item.note.date)
    if (!shardId) continue

    let noteId = item.note.id
    if (usedNoteIds.has(noteId)) {
      do {
        noteId = crypto.randomUUID()
      } while (usedNoteIds.has(noteId))
    }
    usedNoteIds.add(noteId)

    const groupId =
      item.note.groupId && knownGroupIds.has(item.note.groupId) ? item.note.groupId : null
    const stamped: Note = {
      ...item.note,
      id: noteId,
      groupId,
      createdAt: isValidTimestamp(item.note.createdAt) ? item.note.createdAt : timestamp,
      updatedAt: timestamp,
    }
    accepted.push(stamped)

    const entries = byShard.get(shardId) ?? []
    entries.push({ note: stamped, geometry: item.geometry })
    byShard.set(shardId, entries)
  }

  const shards: Record<string, GeometryShard> = {}
  await Promise.all(
    [...byShard.entries()].map(async ([shardId, entries]) => {
      let shard = await readShard(ports, shardId)
      for (const entry of entries) {
        shard = setShardGeometry(shard, entry.note.id, entry.geometry)
      }
      await writeShard(ports, shardId, shard)
      shards[shardId] = shard
    }),
  )

  const manifest = mergeManifests(remoteManifest, {
    version: remoteManifest.version,
    updatedAt: timestamp,
    groups: newGroups,
    notes: accepted,
    deletedNotes: [],
  })
  return { manifest: await writeManifest(ports, manifest), shards }
}

export const importNotes = (args: Parameters<typeof importNotesNow>[0]) =>
  enqueueNotesWrite(() => importNotesNow(args))
