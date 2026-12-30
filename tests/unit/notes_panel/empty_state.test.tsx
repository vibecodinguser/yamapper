// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browser } from 'wxt/browser'
import { NotesPanelApp } from '@/entrypoints/notes-panel/App'
import { LocaleProvider } from '@/hooks/useLocale'
import { NOTES_LOAD_ACTION, type NotesSnapshot } from '@/lib/notes/protocol'
import { resetBrowserMocks } from '@/tests/setup/browser_mock'
import { sampleGroup, sampleNote } from './list_props'

const EMPTY_MESSAGE = 'Заметок пока нет — создайте первую'

const snapshotWith = ({
  notes = [],
  groups = [],
}: {
  notes?: NotesSnapshot['manifest']['notes']
  groups?: NotesSnapshot['manifest']['groups']
}): NotesSnapshot => ({
  manifest: {
    version: 2,
    updatedAt: '2026-12-30T17:22:51.130Z',
    groups,
    deletedNotes: [],
    notes,
  },
  shards: {
    '2026-12': {
      version: 1,
      updatedAt: '2026-12-30T17:22:51.130Z',
      notes: Object.fromEntries(
        notes.map((note) => [note.id, { kind: 'Point' as const, coords: [37.6, 55.7] }]),
      ),
    },
  },
  hiddenIds: [],
})

const renderPanel = () =>
  render(
    <LocaleProvider>
      <NotesPanelApp />
    </LocaleProvider>,
  )

const openMoreMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Ещё' }))

describe('пустое состояние панели заметок', () => {
  let currentSnapshot: NotesSnapshot

  beforeEach(async () => {
    await resetBrowserMocks()
    currentSnapshot = snapshotWith({})
    vi.spyOn(browser.runtime, 'sendMessage').mockImplementation((async (message: unknown) => {
      const action = (message as { action?: string }).action
      if (action === NOTES_LOAD_ACTION) return { ok: true, snapshot: currentSnapshot }
      return { ok: true }
    }) as never)
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:test'),
      revokeObjectURL: vi.fn(),
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('показывает оставшиеся группы без заметок вместо пустого состояния', async () => {
    currentSnapshot = snapshotWith({
      groups: [
        sampleGroup({ id: 'group-1', name: 'Группа 1' }),
        sampleGroup({ id: 'group-2', name: 'Группа 2', order: 1 }),
      ],
    })
    renderPanel()

    await waitFor(() => expect(screen.getByText('Группа 1')).toBeTruthy())
    expect(screen.getByText('Группа 2')).toBeTruthy()
    expect(screen.queryByText(EMPTY_MESSAGE)).toBeNull()

    // Экспортировать нечего: пункт меню отключён, пока заметок нет.
    openMoreMenu()
    expect(screen.getByRole('menuitem', { name: 'Экспорт' }).hasAttribute('disabled')).toBe(true)
  })

  it('показывает пустое состояние, когда нет ни заметок, ни групп', async () => {
    currentSnapshot = snapshotWith({})
    renderPanel()

    await waitFor(() => expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy())

    openMoreMenu()
    expect(screen.getByRole('menuitem', { name: 'Экспорт' }).hasAttribute('disabled')).toBe(true)
  })

  it('экспорт заметок не очищает список', async () => {
    currentSnapshot = snapshotWith({
      notes: [sampleNote({ id: 'note-1', name: 'Старая' })],
    })
    renderPanel()

    await waitFor(() => expect(screen.getByText('Старая')).toBeTruthy())
    expect(screen.queryByText(EMPTY_MESSAGE)).toBeNull()

    openMoreMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Экспорт' }))
    fireEvent.click(screen.getByRole('button', { name: 'Экспортировать' }))

    expect(screen.queryByText(EMPTY_MESSAGE)).toBeNull()
    expect(screen.getByText('Старая')).toBeTruthy()
  })
})
