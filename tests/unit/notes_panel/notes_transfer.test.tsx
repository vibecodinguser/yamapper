// @vitest-environment happy-dom

import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { ExportNotesDialog } from '@/components/notes_panel/ExportNotesDialog'
import { ImportNotesDialog } from '@/components/notes_panel/ImportNotesDialog'
import { LocaleProvider } from '@/hooks/useLocale'
import { useNotesPanel } from '@/hooks/useNotesPanel'
import { createDefaultStyle } from '@/lib/notes/model/style_resolution'
import type { NoteGeometry } from '@/lib/notes/model/types'
import { NOTES_IMPORT_ACTION, NOTES_LOAD_ACTION, type NotesSnapshot } from '@/lib/notes/protocol'
import { exportNotesToText, type ParsedNotesFile } from '@/lib/notes/transfer'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'
import { sampleGroup, sampleNote } from '@/tests/unit/notes_panel/list_props'

const existingGeometry: NoteGeometry = { kind: 'Point', coords: [37.6, 55.7] }
const importedGeometry: NoteGeometry = { kind: 'Point', coords: [38.1, 56.1] }

const snapshot: NotesSnapshot = {
  manifest: {
    version: 2,
    updatedAt: '2026-11-16T10:00:00.000Z',
    groups: [sampleGroup({ id: 'group-1', name: 'Мосты' })],
    deletedNotes: [],
    notes: [sampleNote({ id: 'note-1', name: 'Старая', groupId: 'group-1' })],
  },
  shards: {
    '2026-11': {
      version: 1,
      updatedAt: '2026-11-16T10:00:00.000Z',
      notes: { 'note-1': existingGeometry },
    },
  },
  hiddenIds: [],
}

const renderPanel = () =>
  renderHook(() => useNotesPanel(), {
    wrapper: ({ children }) => <LocaleProvider>{children}</LocaleProvider>,
  })

describe('импорт заметок через панель', () => {
  let sent: Array<Record<string, unknown>> = []
  let currentSnapshot: NotesSnapshot = snapshot

  beforeEach(async () => {
    await resetBrowserMocks()
    sent = []
    currentSnapshot = snapshot
    vi.spyOn(browser.runtime, 'sendMessage').mockImplementation((async (
      message: Record<string, unknown>,
    ) => {
      sent.push(message)
      if (message.action === NOTES_LOAD_ACTION) return { ok: true, snapshot: currentSnapshot }
      if (message.action === NOTES_IMPORT_ACTION) {
        const imported = message.notes as Array<{
          note: { id: string; groupId: string | null }
          geometry: NoteGeometry
        }>
        const patch = {
          manifest: {
            ...currentSnapshot.manifest,
            notes: [...currentSnapshot.manifest.notes, ...imported.map((item) => item.note)],
          },
          shards: {
            ...currentSnapshot.shards,
            '2026-11': {
              ...currentSnapshot.shards['2026-11'],
              notes: {
                ...currentSnapshot.shards['2026-11']?.notes,
                ...Object.fromEntries(imported.map((item) => [item.note.id, item.geometry])),
              },
            },
          },
        }
        currentSnapshot = { ...currentSnapshot, ...patch }
        return { ok: true, patch }
      }
      return { ok: true, patch: { manifest: currentSnapshot.manifest, shards: {} } }
    }) as never)
  })

  afterEach(() => {
    cleanup()
  })

  it('показывает конфликт id, выбирает отмеченные и отправляет одну пакетную мутацию', async () => {
    const { result } = renderPanel()
    await waitFor(() => expect(result.current.status).toBe('ready'))

    const text = exportNotesToText({
      notes: [
        sampleNote({
          id: 'note-1',
          name: 'Конфликтная',
          groupId: 'group-1',
          style: createDefaultStyle('Point'),
        }),
        sampleNote({
          id: 'note-2',
          name: 'Новая',
          groupId: 'group-1',
          style: createDefaultStyle('Point'),
        }),
      ],
      groups: [sampleGroup({ id: 'group-1', name: 'Мосты' })],
      geometries: {
        'note-1': existingGeometry,
        'note-2': importedGeometry,
      },
      format: 'geojson',
    })
    expect(text).not.toBeNull()

    act(() => {
      result.current.openImport()
    })
    await act(async () => {
      await result.current.loadImportFile(
        new File([text ?? ''], 'notes.geojson', { type: 'application/geo+json' }),
      )
    })
    await waitFor(() => expect(result.current.importParsed).not.toBeNull())

    expect(result.current.importPreview?.conflictsByKey).toEqual({ 'geojson-0': true })
    expect(result.current.importSelectedKeys).toEqual(['geojson-0', 'geojson-1'])
    expect(result.current.importPreview?.report).toMatchObject({
      selected: 2,
      noteIdConflicts: 1,
      groupsCreated: 0,
      groupsReused: 1,
    })

    act(() => {
      result.current.toggleImportKey('geojson-1', false)
    })
    expect(result.current.importPreview?.report).toMatchObject({
      selected: 1,
      notes: 1,
      noteIdConflicts: 1,
    })

    act(() => {
      result.current.confirmImport()
    })
    await waitFor(() => expect(result.current.importOpen).toBe(false))

    const importMessage = sent.find((message) => message.action === NOTES_IMPORT_ACTION)
    expect(importMessage).toBeDefined()
    const importedNotes = (importMessage?.notes ?? []) as Array<{
      note: { id: string; name: string; groupId: string | null }
    }>
    expect(importedNotes).toHaveLength(1)
    expect(importedNotes[0]?.note.name).toBe('Конфликтная')
    expect(importedNotes[0]?.note.id).not.toBe('note-1')
    expect(importedNotes[0]?.note.groupId).toBe('group-1')
    expect(result.current.notes.map((note) => note.name)).toContain('Конфликтная')
  })

  it('показывает ошибку разбора и позволяет выбрать файл заново', async () => {
    const { result } = renderPanel()
    await waitFor(() => expect(result.current.status).toBe('ready'))

    act(() => {
      result.current.openImport()
    })
    await act(async () => {
      await result.current.loadImportFile(new File(['просто текст'], 'notes.txt'))
    })
    await waitFor(() => expect(result.current.importError).toBe('Формат файла не распознан'))
    expect(result.current.importParsed).toBeNull()

    act(() => {
      result.current.closeImport()
    })
    expect(result.current.importOpen).toBe(false)
  })
})

describe('диалоги переноса', () => {
  afterEach(() => {
    cleanup()
  })

  it('экспорт выбирает формат и объём, подсказывает про CSV', () => {
    const onExport = vi.fn()
    render(
      <LocaleProvider>
        <ExportNotesDialog allCount={3} selectedCount={1} onCancel={vi.fn()} onExport={onExport} />
      </LocaleProvider>,
    )

    expect(screen.getByRole('dialog', { name: 'Экспорт заметок' })).toBeTruthy()
    const csvRadio = screen.getByRole('radio', { name: 'CSV' })
    expect(csvRadio.closest('.notes-panel__check')).not.toBeNull()
    fireEvent.click(csvRadio)
    expect(screen.getByText('CSV выгружает только точечные заметки')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Отмеченные заметки (1)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Экспортировать' }))

    expect(onExport).toHaveBeenCalledWith('csv', 'selected')
  })

  it('импорт показывает предпросмотр, конфликт и считает выбор', () => {
    const parsed: ParsedNotesFile = {
      format: 'geojson',
      groups: [],
      items: [
        {
          key: 'a',
          sourceId: 'note-1',
          kind: 'Point',
          name: 'Точка',
          description: '',
          date: '14-11-2026',
          icon: null,
          showLabel: false,
          style: createDefaultStyle('Point'),
          geometry: importingPoint(),
          groupId: null,
          groupName: 'Мосты',
        },
      ],
      warnings: [{ code: 'INVALID_ROW', row: 2 }],
    }
    const onToggle = vi.fn()
    const onConfirm = vi.fn()
    render(
      <LocaleProvider>
        <ImportNotesDialog
          fileName="notes.geojson"
          parsed={parsed}
          selectedKeys={['a']}
          conflictsByKey={{ a: true }}
          report={{
            selected: 1,
            notes: 1,
            groupsCreated: 0,
            groupsReused: 1,
            noteIdConflicts: 1,
            groupIdConflicts: 0,
          }}
          error={null}
          importing={false}
          onChooseFile={vi.fn()}
          onToggle={onToggle}
          onSelectAll={vi.fn()}
          onCancel={vi.fn()}
          onConfirm={onConfirm}
        />
      </LocaleProvider>,
    )

    expect(screen.getByRole('dialog', { name: 'Импорт заметок' })).toBeTruthy()
    expect(screen.getByText('id занят — будет создан новый')).toBeTruthy()
    expect(screen.getByText('Пропущено объектов: 1')).toBeTruthy()

    const checkbox = screen.getByRole('checkbox')
    expect(checkbox.closest('.notes-panel__check')).not.toBeNull()
    fireEvent.click(checkbox)
    expect(onToggle).toHaveBeenCalledWith('a', false)

    fireEvent.click(screen.getByRole('button', { name: 'Импортировать' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })
})

const importingPoint = (): NoteGeometry => ({ kind: 'Point', coords: [38.1, 56.1] })
