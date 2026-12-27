import { describe, expect, it } from 'vitest'
import { NOTES_MANIFEST_VERSION, type NotesManifest } from '@/lib/notes/model/manifest'
import type { Note, NoteGeometry, NoteGroup } from '@/lib/notes/model/types'
import {
  buildNotesExportFileName,
  exportNotesToText,
  parseNotesTransferFile,
  planNotesImport,
} from '@/lib/notes/transfer'
import { sampleGroup, sampleNote } from '@/tests/unit/notes_panel/list_props'

const emptySnapshot = (): { manifest: NotesManifest } => ({
  manifest: {
    version: NOTES_MANIFEST_VERSION,
    updatedAt: '2026-01-01T00:00:00.000Z',
    groups: [],
    notes: [],
    deletedNotes: [],
  },
})

const group: NoteGroup = sampleGroup({
  id: 'group-1',
  name: 'Мосты',
  color: '#2f9e6e',
  order: 1,
})

const geometries: Record<string, NoteGeometry> = {
  'point-1': { kind: 'Point', coords: [37.6, 55.7] },
  'line-1': {
    kind: 'Line',
    coords: [
      [37.6, 55.7],
      [37.7, 55.8],
    ],
  },
  'polygon-1': {
    kind: 'Polygon',
    coords: [
      [37.6, 55.7],
      [37.7, 55.7],
      [37.7, 55.8],
      [37.6, 55.7],
    ],
  },
  'square-1': {
    kind: 'Square',
    corners: [
      [37.6, 55.7],
      [37.7, 55.8],
    ],
  },
  'circle-1': {
    kind: 'Circle',
    center: [37.65, 55.75],
    radiusMeters: 250,
  },
}

const notes: Note[] = [
  sampleNote({
    id: 'point-1',
    kind: 'Point',
    name: 'Точка & <x>',
    description: 'Описание точки',
    date: '14-11-2026',
    icon: { kind: 'builtin', value: 'star' },
    showLabel: true,
    style: { color: '#ff8c42', fillColor: null, hatch: null, opacity: 0.7, strokeWidth: 5 },
    groupId: group.id,
  }),
  sampleNote({
    id: 'line-1',
    kind: 'Line',
    name: 'Линия',
    description: '',
    date: '15-11-2026',
    style: { color: null, fillColor: null, hatch: null, opacity: 1, strokeWidth: 2 },
  }),
  sampleNote({
    id: 'polygon-1',
    kind: 'Polygon',
    name: 'Полигон',
    date: '16-11-2026',
    style: {
      color: '#1a8cff',
      fillColor: '#1a8cff',
      hatch: { pattern: 'grid' },
      opacity: 0.85,
      strokeWidth: 3,
    },
  }),
  sampleNote({
    id: 'square-1',
    kind: 'Square',
    name: 'Квадрат',
    date: '17-11-2026',
    style: {
      color: '#e96b7c',
      fillColor: '#e96b7c',
      hatch: { pattern: 'dots' },
      opacity: 0.85,
      strokeWidth: 4,
    },
  }),
  sampleNote({
    id: 'circle-1',
    kind: 'Circle',
    name: 'Круг',
    date: '18-11-2026',
    style: {
      color: '#c44fa0',
      fillColor: '#c44fa0',
      hatch: { pattern: 'horizontal' },
      opacity: 0.85,
      strokeWidth: 3,
    },
  }),
]

const parseAndPlan = (text: string, fileName: string) => {
  const parsed = parseNotesTransferFile({ fileName, text, today: '01-01-2026' })
  expect(parsed.ok).toBe(true)
  if (!parsed.ok) throw new Error(parsed.error)

  let counter = 0
  const plan = planNotesImport({
    file: parsed.value,
    snapshot: emptySnapshot(),
    now: '2026-01-01T00:00:00.000Z',
    today: '01-01-2026',
    newId: () => `new-${++counter}`,
  })
  return { parsed: parsed.value, plan }
}

describe('перенос заметок: экспорт → импорт', () => {
  it('имя файла начинается с префикса yamapper-', () => {
    expect(buildNotesExportFileName('geojson', new Date(2026, 10, 16))).toBe(
      'yamapper-notes-2026-11-16.geojson',
    )
    expect(buildNotesExportFileName('csv', new Date(2026, 10, 16))).toBe(
      'yamapper-notes-2026-11-16.csv',
    )
  })

  for (const format of ['geojson', 'kml', 'gpx'] as const) {
    it(`${format}: сохраняет геометрию, название, группу и стиль`, () => {
      const text = exportNotesToText({
        notes,
        groups: [group],
        geometries,
        format,
      })
      expect(text).not.toBeNull()

      const { parsed, plan } = parseAndPlan(text ?? '', `notes.${format}`)

      expect(parsed.format).toBe(format)
      expect(parsed.groups).toHaveLength(1)
      expect(plan.groups).toHaveLength(1)
      expect(plan.groups[0]).toMatchObject({
        id: group.id,
        name: group.name,
        color: group.color,
        order: group.order,
      })
      expect(plan.notes).toHaveLength(notes.length)

      for (const source of notes) {
        const restored = plan.notes.find((item) => item.note.id === source.id)
        expect(restored).toBeDefined()
        if (!restored) continue
        expect(restored.note).toMatchObject({
          id: source.id,
          kind: source.kind,
          name: source.name,
          description: source.description,
          date: source.date,
          icon: source.icon,
          showLabel: source.showLabel,
          style: source.style,
          groupId: source.groupId,
        })
        expect(restored.geometry).toEqual(geometries[source.id])
      }
    })
  }

  it('CSV сохраняет точки: название, координату, описание и группу', () => {
    const text = exportNotesToText({
      notes,
      groups: [group],
      geometries,
      format: 'csv',
    })
    expect(text).toContain('name,coordinate,description,group')
    expect(text).not.toContain('Линия')

    const { parsed, plan } = parseAndPlan(text ?? '', 'notes.csv')

    expect(parsed.format).toBe('csv')
    expect(plan.notes).toHaveLength(1)
    expect(plan.groups).toHaveLength(1)
    expect(plan.groups[0]?.name).toBe('Мосты')
    expect(plan.notes[0]).toMatchObject({
      note: {
        kind: 'Point',
        name: 'Точка & <x>',
        description: 'Описание точки',
        date: '01-01-2026',
        groupId: plan.groups[0]?.id,
      },
      geometry: { kind: 'Point', coords: [37.6, 55.7] },
    })
  })

  it('выгрузка выбранных заметок тянет только их группы', () => {
    const text = exportNotesToText({
      notes: [...notes, sampleNote({ id: 'other-1', kind: 'Point', groupId: 'other-group' })],
      groups: [group, sampleGroup({ id: 'other-group', name: 'Другие' })],
      geometries: {
        ...geometries,
        'other-1': { kind: 'Point', coords: [37.5, 55.6] },
      },
      format: 'geojson',
      noteIds: ['point-1'],
    })
    const parsed = parseNotesTransferFile({
      fileName: 'selected.geojson',
      text: text ?? '',
      today: '01-01-2026',
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.items.map((item) => item.sourceId)).toEqual(['point-1'])
    expect(parsed.value.groups.map((item) => item.id)).toEqual([group.id])
  })

  it('внешний GeoJSON сопоставляет вид, стиль и группу по свойствам', () => {
    const text = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'external-1',
          properties: {
            name: 'Внешняя точка',
            description: 'Из другого редактора',
            stroke: '#ff0000',
            'stroke-width': 4,
            'stroke-opacity': 0.5,
            group: 'Своя группа',
          },
          geometry: { type: 'Point', coordinates: [37.5, 55.6] },
        },
        {
          type: 'Feature',
          properties: {
            name: 'Внешний полигон',
            fill: '#00ff00',
            'stroke-width': 2,
          },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [37.5, 55.6],
                [37.6, 55.6],
                [37.6, 55.7],
                [37.5, 55.6],
              ],
            ],
          },
        },
      ],
    })
    const parsed = parseNotesTransferFile({
      fileName: 'external.json',
      text,
      today: '01-01-2026',
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return

    const [point, polygon] = parsed.value.items
    expect(point).toMatchObject({
      kind: 'Point',
      sourceId: 'external-1',
      name: 'Внешняя точка',
      description: 'Из другого редактора',
      groupName: 'Своя группа',
      style: { color: '#ff0000', strokeWidth: 4, opacity: 0.5 },
    })
    expect(polygon).toMatchObject({
      kind: 'Polygon',
      style: { fillColor: '#00ff00', strokeWidth: 2 },
    })
  })

  it('CSV понимает русские заголовки, разделитель ; и пропускает битые строки', () => {
    const text = [
      'Название;Координата;Описание;Группа',
      'Точка;"37.6, 55.7";Описание;Группа',
      'Битая;нет координат;Описание;Группа',
    ].join('\r\n')
    const parsed = parseNotesTransferFile({
      fileName: 'points.csv',
      text,
      today: '01-01-2026',
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.items).toHaveLength(1)
    expect(parsed.value.items[0]).toMatchObject({
      name: 'Точка',
      description: 'Описание',
      groupName: 'Группа',
      geometry: { kind: 'Point', coords: [37.6, 55.7] },
    })
    expect(parsed.value.warnings).toEqual([{ code: 'INVALID_ROW', row: 3 }])
  })

  it('сообщает об ошибке формата и пустом файле', () => {
    expect(parseNotesTransferFile({ fileName: 'notes.txt', text: 'просто текст' })).toEqual({
      ok: false,
      error: 'UNSUPPORTED_FORMAT',
    })
    expect(parseNotesTransferFile({ fileName: 'notes.geojson', text: '{"type":' })).toEqual({
      ok: false,
      error: 'INVALID_GEOJSON',
    })
    expect(parseNotesTransferFile({ fileName: 'notes.csv', text: 'name,description' })).toEqual({
      ok: false,
      error: 'CSV_HEADER',
    })
  })
})
