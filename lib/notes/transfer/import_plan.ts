import { formatDateDisplay, isValidDisplayDate } from '@/lib/date_format'
import { NOTE_PALETTE } from '../model/palette'
import { isSupportedColor } from '../model/style_resolution'
import type { Note, NoteGeometry, NoteGroup } from '../model/types'
import type { NotesSnapshot } from '../protocol'
import type { ImportCandidate, ImportedGroup, ParsedNotesFile } from './types'

/**
 * План импорта: что именно уедет в хранилище.
 *
 * Чистая функция над снимком и разобранным файлом: панель показывает по нему
 * предпросмотр, а подтверждение отправляет его одной пакетной мутацией.
 * Правила групп и конфликтов id проверяются здесь, поэтому одинаковы для
 * предпросмотра и финальной отправки.
 */
export type NotesImportPlanOptions = {
  file: ParsedNotesFile
  snapshot: Pick<NotesSnapshot, 'manifest'>
  /** Не задано — импортировать всё; пустой набор — ничего. */
  selectedKeys?: ReadonlySet<string>
  now?: string
  today?: string
  newId?: () => string
}

export type PlannedNote = {
  note: Note
  geometry: NoteGeometry
}

export type NotesImportReport = {
  selected: number
  notes: number
  groupsCreated: number
  groupsReused: number
  noteIdConflicts: number
  groupIdConflicts: number
}

export type NotesImportPlan = {
  groups: NoteGroup[]
  notes: PlannedNote[]
  report: NotesImportReport
  /** Ключи отмеченных объектов, у которых исходный id уже занят. */
  conflictsByKey: Record<string, boolean>
}

const groupNameKey = (value: string | null | undefined): string =>
  (value ?? '').trim().toLowerCase()

const isDisplayDate = (value: string): boolean =>
  /^\d{2}-\d{2}-\d{4}$/.test(value) && isValidDisplayDate(value)

export const planNotesImport = ({
  file,
  snapshot,
  selectedKeys,
  now = new Date().toISOString(),
  today = formatDateDisplay(new Date()),
  newId = () => crypto.randomUUID(),
}: NotesImportPlanOptions): NotesImportPlan => {
  const manifest = snapshot.manifest
  const existingGroups = manifest.groups
  const existingById = new Map(existingGroups.map((group) => [group.id, group]))
  const existingByName = new Map<string, NoteGroup>()
  for (const group of existingGroups) {
    const key = groupNameKey(group.name)
    if (key && !existingByName.has(key)) existingByName.set(key, group)
  }

  const allSelected = selectedKeys === undefined
  const selectedCandidates = file.items.filter(
    (candidate) => allSelected || selectedKeys.has(candidate.key),
  )

  const neededSourceIds = new Set<string>()
  const neededNames = new Set<string>()
  for (const candidate of selectedCandidates) {
    const sourceId = candidate.groupId?.trim()
    if (sourceId) neededSourceIds.add(sourceId)
    const nameKey = groupNameKey(candidate.groupName)
    if (nameKey) neededNames.add(nameKey)
  }

  const declarations: ImportedGroup[] = file.groups
    .filter(
      (declaration) =>
        allSelected ||
        (declaration.id !== null && neededSourceIds.has(declaration.id.trim())) ||
        (groupNameKey(declaration.name) !== '' && neededNames.has(groupNameKey(declaration.name))),
    )
    .map((declaration) => ({ ...declaration, id: declaration.id?.trim() || null }))

  const declaredIds = new Set(
    declarations.map((declaration) => declaration.id).filter((id): id is string => id !== null),
  )
  const declaredNames = new Set(
    declarations.map((declaration) => groupNameKey(declaration.name)).filter((name) => name !== ''),
  )
  for (const candidate of selectedCandidates) {
    const sourceId = candidate.groupId?.trim() || null
    const name = (candidate.groupName ?? '').trim()
    const nameKey = groupNameKey(name)

    if (sourceId) {
      if (declaredIds.has(sourceId) || existingById.has(sourceId)) continue
      if (!nameKey) continue
      declarations.push({ id: sourceId, name, color: '', order: Number.NaN })
      declaredIds.add(sourceId)
      declaredNames.add(nameKey)
    } else if (nameKey && !declaredNames.has(nameKey) && !existingByName.has(nameKey)) {
      declarations.push({ id: null, name, color: '', order: Number.NaN })
      declaredNames.add(nameKey)
    }
  }

  const usedGroupIds = new Set(existingGroups.map((group) => group.id))
  let maxOrder = existingGroups.reduce(
    (maximum, group) => Math.max(maximum, Number.isFinite(group.order) ? group.order : 0),
    -1,
  )
  const plannedGroups = new Map<string, NoteGroup>()
  const plannedByName = new Map<string, NoteGroup>()
  const resolvedBySourceId = new Map<string, string>()
  const resolvedByName = new Map<string, string>()
  const reusedGroupIds = new Set<string>()
  let groupIdConflicts = 0

  const resolveDeclaration = (declaration: ImportedGroup): string | null => {
    const sourceId = declaration.id?.trim() || null
    const name = (declaration.name ?? '').trim()
    const nameKey = groupNameKey(name)

    if (sourceId) {
      const existing = existingById.get(sourceId)
      if (existing) {
        const existingNameKey = groupNameKey(existing.name)
        if (nameKey && existingNameKey && existingNameKey !== nameKey) groupIdConflicts += 1
        resolvedBySourceId.set(sourceId, existing.id)
        if (nameKey) resolvedByName.set(nameKey, existing.id)
        reusedGroupIds.add(existing.id)
        return existing.id
      }
      const planned = plannedGroups.get(sourceId)
      if (planned) {
        resolvedBySourceId.set(sourceId, planned.id)
        if (nameKey) resolvedByName.set(nameKey, planned.id)
        return planned.id
      }
    }

    if (nameKey) {
      const existing = existingByName.get(nameKey)
      if (existing) {
        resolvedByName.set(nameKey, existing.id)
        if (sourceId) resolvedBySourceId.set(sourceId, existing.id)
        reusedGroupIds.add(existing.id)
        return existing.id
      }
      const planned = plannedByName.get(nameKey)
      if (planned) {
        resolvedByName.set(nameKey, planned.id)
        if (sourceId) resolvedBySourceId.set(sourceId, planned.id)
        return planned.id
      }
    }

    if (!sourceId && !nameKey) return null

    let assignedId = sourceId
    if (assignedId && usedGroupIds.has(assignedId)) {
      groupIdConflicts += 1
      assignedId = null
    }
    if (!assignedId) {
      do {
        assignedId = newId()
      } while (usedGroupIds.has(assignedId))
    }

    const order = Number.isFinite(declaration.order) ? declaration.order : maxOrder + 1
    maxOrder = Math.max(maxOrder, order)
    const color = isSupportedColor(declaration.color)
      ? declaration.color.trim()
      : NOTE_PALETTE[(existingGroups.length + plannedGroups.size) % NOTE_PALETTE.length]

    const group: NoteGroup = {
      id: assignedId,
      name: name || sourceId || assignedId,
      color,
      order,
      createdAt: now,
      updatedAt: now,
    }
    plannedGroups.set(group.id, group)
    usedGroupIds.add(group.id)
    if (nameKey) plannedByName.set(nameKey, group)
    if (sourceId) resolvedBySourceId.set(sourceId, group.id)
    return group.id
  }

  for (const declaration of declarations) resolveDeclaration(declaration)

  const resolveCandidateGroup = (candidate: ImportCandidate): string | null => {
    const sourceId = candidate.groupId?.trim() || null
    const nameKey = groupNameKey(candidate.groupName)

    if (sourceId) {
      const fromSource = resolvedBySourceId.get(sourceId)
      if (fromSource) return fromSource
      if (existingById.has(sourceId)) return sourceId
      const planned = plannedGroups.get(sourceId)
      if (planned) return planned.id
      if (nameKey) {
        const existing = existingByName.get(nameKey)
        if (existing) return existing.id
        const plannedByNameMatch = plannedByName.get(nameKey)
        if (plannedByNameMatch) return plannedByNameMatch.id
      }
      return null
    }

    if (nameKey) {
      const existing = existingByName.get(nameKey)
      if (existing) return existing.id
      const planned = plannedByName.get(nameKey)
      if (planned) return planned.id
      const resolved = resolvedByName.get(nameKey)
      if (resolved) return resolved
    }
    return null
  }

  const usedNoteIds = new Set<string>()
  for (const note of manifest.notes) usedNoteIds.add(note.id)
  for (const tombstone of manifest.deletedNotes ?? []) usedNoteIds.add(tombstone.id)

  const notes: PlannedNote[] = []
  const conflictsByKey: Record<string, boolean> = {}
  let noteIdConflicts = 0

  for (const candidate of selectedCandidates) {
    const sourceId = candidate.sourceId?.trim() || null
    let noteId: string

    if (sourceId && !usedNoteIds.has(sourceId)) {
      noteId = sourceId
    } else {
      if (sourceId) {
        noteIdConflicts += 1
        conflictsByKey[candidate.key] = true
      }
      do {
        noteId = newId()
      } while (usedNoteIds.has(noteId))
    }
    usedNoteIds.add(noteId)

    const date = isDisplayDate(candidate.date) ? candidate.date : today
    const groupId = resolveCandidateGroup(candidate)
    notes.push({
      note: {
        id: noteId,
        kind: candidate.kind,
        name: candidate.name,
        description: candidate.description,
        date,
        icon: candidate.icon,
        showLabel: candidate.showLabel,
        style: candidate.style,
        groupId,
        createdAt: now,
        updatedAt: now,
      },
      geometry: candidate.geometry,
    })
  }

  return {
    groups: [...plannedGroups.values()],
    notes,
    conflictsByKey,
    report: {
      selected: selectedCandidates.length,
      notes: notes.length,
      groupsCreated: plannedGroups.size,
      groupsReused: reusedGroupIds.size,
      noteIdConflicts,
      groupIdConflicts,
    },
  }
}
