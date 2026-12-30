// @vitest-environment happy-dom

import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, it, vi } from 'vitest'
import { Header } from '@/components/Header'
import { ExportNotesDialog } from '@/components/notes_panel/ExportNotesDialog'
import { ImportNotesDialog } from '@/components/notes_panel/ImportNotesDialog'
import { NoteList as NoteListBase } from '@/components/notes_panel/NoteList'
import { NoteProperties } from '@/components/notes_panel/NoteProperties'
import { PoligonTab } from '@/components/PoligonTab'
import { SettingsTab } from '@/components/SettingsTab'
import { UploadReport } from '@/components/UploadReport'
import { createDefaultStyle } from '@/lib/notes/model/style_resolution'
import type { Note } from '@/lib/notes/model/types'
import type { ParsedNotesFile } from '@/lib/notes/transfer'
import { cleanupA11y, expectNoA11yViolations, renderA11y } from '@/tests/setup/a11y'
import { listProps, type NoteListProps } from '@/tests/unit/notes_panel/list_props'

const noop = () => {}

afterEach(() => {
  cleanupA11y()
  vi.restoreAllMocks()
})

const settingsTabProps = {
  colorScheme: {
    scheme: null,
    isLoaded: true,
    setScheme: noop,
  },
  selectionFill: {
    settings: { enabled: true, color: '#2e9d4f' },
    isLoaded: true,
    draftInput: '2e9d4f',
    validationError: null,
    setEnabled: noop,
    handleColorInputChange: noop,
    handleColorPickerChange: noop,
  },
  strokeColor: {
    inputValue: 'ff0000',
    effectiveColor: '#ff0000',
    validationError: null,
    applyStatus: 'idle' as const,
    isLoaded: true,
    isEnabled: true,
    setEnabled: noop,
    handleInputChange: noop,
  },
  reloadAfterUpload: {
    isEnabled: false,
    isLoaded: true,
    setIsEnabled: noop,
    canChange: true,
  },
  splitViewButton: {
    isEnabled: true,
    isLoaded: true,
    setIsEnabled: noop,
  },
  notesButton: {
    isEnabled: true,
    isLoaded: true,
    setIsEnabled: noop,
    permissionDenied: false,
  },
  nspdButton: {
    isEnabled: false,
    isLoaded: true,
    setIsEnabled: noop,
    permissionDenied: null,
    requestAccess: noop,
  },
  pointCounter: {
    isEnabled: true,
    isLoaded: true,
    setIsEnabled: noop,
  },
  goToLinks: {
    isMenuEnabled: true,
    isLoaded: true,
    items: [
      { name: 'OpenStreetMap', active: true },
      { name: 'Nakarte', active: false },
    ],
    setIsMenuEnabled: noop,
    setItemActive: noop,
    moveItemBy: noop,
    reorderItems: noop,
  },
}

/**
 * Обёртка со значениями группировки по умолчанию.
 *
 * Почти все проверки списка — про строку заметки и её действия; группы нужны
 * только в отдельных тестах, и там они передаются явно.
 */
const NoteList = (props: Partial<NoteListProps>) => <NoteListBase {...listProps(props)} />

describe('a11y: Header', () => {
  it('без нарушений', async () => {
    const { container } = renderA11y(<Header />)

    await expectNoA11yViolations(container)
  })
})

describe('a11y: PoligonTab', () => {
  it('без нарушений в состоянии загрузки файла', async () => {
    const { container } = renderA11y(
      <PoligonTab
        isUploading={false}
        progress={0}
        currentFileName={null}
        uploadStatus={null}
        isLoggedIn={false}
        onRequireAuth={noop}
        onUpload={noop}
        onCancelUpload={noop}
        onResetUpload={noop}
      />,
    )

    await expectNoA11yViolations(container)
  })
})

describe('a11y: SettingsTab', () => {
  it('без нарушений', async () => {
    const { container } = renderA11y(<SettingsTab {...settingsTabProps} />)

    await expectNoA11yViolations(container)
  })

  it('без нарушений при отказе в доступе к НСПД', async () => {
    const { container } = renderA11y(
      <SettingsTab
        {...settingsTabProps}
        nspdButton={{ ...settingsTabProps.nspdButton, permissionDenied: 'nspd' }}
      />,
    )

    await expectNoA11yViolations(container)
  })

  it('без нарушений во вкладке «Стиль» с заливкой выделения', async () => {
    const { container } = renderA11y(<SettingsTab {...settingsTabProps} />)

    fireEvent.click(screen.getByRole('tab', { name: 'Стиль' }))

    await expectNoA11yViolations(container)
  })
})

describe('a11y: UploadReport', () => {
  it('без нарушений для успеха со сводкой и откатом', async () => {
    const { container } = renderA11y(
      <UploadReport
        status={{
          level: 'success',
          message: 'Загружено',
          fileResults: [{ name: 'area.geojson', ok: true }],
          batch: {
            batchId: 'batch-1',
            date: '2026-12-26',
            files: ['area.geojson'],
            objectCount: 3,
            createdAt: 100,
          },
        }}
        undo={{ isUndoing: false, onUndo: noop }}
      />,
    )

    await expectNoA11yViolations(container)
  })

  it('без нарушений для статуса ошибки', async () => {
    const { container } = renderA11y(
      <UploadReport
        status={{
          level: 'error',
          code: 'AUTH_REQUIRED',
          message: 'Ошибка загрузки',
          fileResults: [{ name: 'area.geojson', ok: false, message: 'Нет доступа' }],
        }}
        onDismiss={noop}
        onRequireAuth={noop}
      />,
    )

    await expectNoA11yViolations(container)
  })

  it('без нарушений со свёрнутым списком файлов и действиями результата', async () => {
    const files = ['a.geojson', 'b.geojson', 'c.geojson', 'd.geojson']
    const { container } = renderA11y(
      <UploadReport
        status={{
          level: 'success',
          message: 'Загружено',
          fileResults: files.map((name) => ({ name, ok: true })),
          batch: {
            batchId: 'batch-2',
            date: '2026-12-30',
            files,
            objectCount: 12,
            createdAt: 200,
          },
          appendedToExistingDate: true,
          geometrySummary: { splitCount: 2, blockedCount: 0 },
        }}
        undo={{ isUndoing: false, onUndo: noop }}
        onUploadMore={noop}
        onReloadMap={noop}
      />,
    )

    await expectNoA11yViolations(container)
  })
})

const sampleNote: Note = {
  id: 'note-1',
  kind: 'Point',
  name: '14.11.2026 Точка',
  description: 'Описание',
  date: '14-11-2026',
  icon: null,
  showLabel: false,
  style: { color: '#1a8cff', fillColor: null, hatch: null, opacity: 1, strokeWidth: 3 },
  groupId: null,
  createdAt: '2026-11-14T10:00:00.000Z',
  updatedAt: '2026-11-14T10:00:00.000Z',
}

describe('a11y: список заметок', () => {
  it('без нарушений для списка', async () => {
    const { container } = renderA11y(
      <NoteList notes={[sampleNote]} hiddenIds={[]} selectedId={null} onSelect={noop} />,
    )

    await expectNoA11yViolations(container)
  })
})

describe('a11y: свойства заметки', () => {
  it('без нарушений в дефолтном состоянии', async () => {
    const { container } = renderA11y(
      <NoteProperties
        note={sampleNote}
        fallbackName="14.11.2026 Точка"
        onPatch={noop}
        onBack={noop}
        groups={[]}
        onMoveToGroup={() => {}}
      />,
    )

    await expectNoA11yViolations(container)
  })
})

const parsedNotes: ParsedNotesFile = {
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
      geometry: { kind: 'Point', coords: [37.6, 55.7] },
      groupId: null,
      groupName: null,
    },
  ],
  warnings: [],
}

describe('a11y: перенос заметок', () => {
  it('диалог экспорта без нарушений', async () => {
    const { container } = renderA11y(
      <ExportNotesDialog allCount={1} selectedCount={0} onCancel={noop} onExport={noop} />,
    )

    await expectNoA11yViolations(container)
  })

  it('диалог импорта с предпросмотром без нарушений', async () => {
    const { container } = renderA11y(
      <ImportNotesDialog
        fileName="notes.geojson"
        parsed={parsedNotes}
        selectedKeys={['a']}
        conflictsByKey={{}}
        report={{
          selected: 1,
          notes: 1,
          groupsCreated: 0,
          groupsReused: 0,
          noteIdConflicts: 0,
          groupIdConflicts: 0,
        }}
        error={null}
        importing={false}
        onChooseFile={noop}
        onToggle={noop}
        onSelectAll={noop}
        onCancel={noop}
        onConfirm={noop}
      />,
    )

    await expectNoA11yViolations(container)
  })
})
