import { useEffect, useState } from 'react'
import { ConfirmDeleteDialog } from '@/components/notes_panel/ConfirmDeleteDialog'
import { DeleteGroupDialog } from '@/components/notes_panel/DeleteGroupDialog'
import { ExportNotesDialog } from '@/components/notes_panel/ExportNotesDialog'
import { ImportNotesDialog } from '@/components/notes_panel/ImportNotesDialog'
import { ListToolbar } from '@/components/notes_panel/ListToolbar'
import { NoteList } from '@/components/notes_panel/NoteList'
import { NoteProperties } from '@/components/notes_panel/NoteProperties'
import { PanelHeader, type PanelLayout } from '@/components/notes_panel/PanelHeader'
import { PanelStatus } from '@/components/notes_panel/PanelStatus'
import { PanelToasts } from '@/components/notes_panel/PanelToasts'
import { usePanelFitHeight } from '@/hooks/notes_panel/usePanelFitHeight'
import { useLocale } from '@/hooks/useLocale'
import { useNotesPanel } from '@/hooks/useNotesPanel'
import { buildAutoNoteName } from '@/lib/notes/model/autonames'
import type { Note } from '@/lib/notes/model/types'
import { kindLabelKey } from '@/lib/notes/panel/labels'
import { NOTES_PANEL_STATE_MESSAGE } from '@/lib/notes_panel/host'

/** Квадрат и круг рисуются протяжкой, остальные — кликами по вершинам. */
const isDragShape = (kind: Note['kind']): boolean => kind === 'Square' || kind === 'Circle'

/** Приложение панели заметок: список и свойства. */
export const NotesPanelApp = () => {
  const { t } = useLocale()
  const panel = useNotesPanel()
  const [layout, setLayout] = useState<PanelLayout>('compact')
  const [groupToDelete, setGroupToDelete] = useState<string | null>(null)
  /**
   * Что ждёт подтверждения: одна заметка или пачка отмеченных.
   *
   * Удаление спрашивает подтверждение, как нативный редактор: промах по
   * иконке в строке иначе сразу уносил бы объект с карты.
   */
  const [pendingDelete, setPendingDelete] = useState<
    { kind: 'note'; id: string } | { kind: 'bulk' } | null
  >(null)
  const [exportDialog, setExportDialog] = useState<{ scope: 'all' | 'selected' } | null>(null)

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== window.parent) return
      const data = event.data as { action?: string; layout?: string } | null
      if (data?.action === NOTES_PANEL_STATE_MESSAGE) {
        setLayout(data.layout === 'full' ? 'full' : 'compact')
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  const selectedId = panel.selectedNote?.id ?? ''
  /**
   * Карточка свойств рисуется только для существующей заметки.
   *
   * Если выбранной заметки в снимке уже нет (удалили на другом устройстве,
   * сменился аккаунт), показываем список: иначе не рисуется ни карточка, ни
   * список, и панель выглядит пустой.
   */
  const showsProperties = panel.mode === 'properties' && panel.selectedNote !== null

  // Карточка свойств выше списка: панель подстраивает высоту, чтобы блоки
  // оформления не прятались под прокруткой.
  usePanelFitHeight(panel.mode, panel.selectedNote?.id ?? null)

  const fallbackName = (note: Note): string =>
    buildAutoNoteName({
      date: note.date,
      kindLabel: t(kindLabelKey(note.kind)),
      existingNames: panel.notes.filter((item) => item.id !== note.id).map((item) => item.name),
    })

  /** Имя в вопросе об удалении: пустое название показываем автоименем. */
  const pendingDeleteName =
    pendingDelete?.kind === 'note'
      ? (() => {
          const target = panel.notes.find((note) => note.id === pendingDelete.id)
          if (!target) return ''
          return target.name.trim() || fallbackName(target)
        })()
      : ''

  return (
    <div className="notes-panel">
      <PanelHeader
        mode={panel.mode}
        search={{ value: panel.query, onChange: panel.setQuery }}
        filteredSummary={
          panel.status === 'ready' && panel.hasNarrowing
            ? { shown: panel.notes.length, total: panel.totalCount }
            : null
        }
        layout={layout}
        onToggleLayout={setLayout}
      />

      <div className="notes-panel__body">
        <PanelStatus
          status={panel.status}
          onLogin={panel.login}
          onGrantPermission={panel.grantPermission}
          onRetry={() => panel.loadNotes()}
        />

        {panel.status === 'ready' && !showsProperties && (
          <ListToolbar
            create={{
              drawing: Boolean(panel.drawingKind),
              onCreateGroup: () => panel.createGroup(t('notesPanel.newGroupName')),
              onStartDrawing: panel.startDrawing,
            }}
            filters={{
              filter: panel.filters,
              groups: panel.groups,
              onChange: panel.setFilters,
              onReset: panel.resetFilters,
            }}
            transfer={{
              onImport: (file) => {
                panel.openImport()
                void panel.loadImportFile(file)
              },
              onExport: () => setExportDialog({ scope: 'all' }),
            }}
            hasNotes={panel.notes.length > 0}
            selection={{
              count: panel.checkedIds.length,
              allSelected:
                panel.notes.length > 0 &&
                panel.notes.every((note) => panel.checkedIds.includes(note.id)),
              groups: panel.groups,
              onSelectAll: () => panel.toggleSelectAll(panel.notes.map((note) => note.id)),
              onClear: panel.clearChecked,
              /*
               * Как и удаление одной заметки — через подтверждение, а не
               * сразу: пачка необратима, а тост «Отменить» возвращает только
               * одну заметку.
               */
              onDelete: () => setPendingDelete({ kind: 'bulk' }),
              onMoveToGroup: panel.moveCheckedToGroup,
              onExport: () => setExportDialog({ scope: 'selected' }),
            }}
          />
        )}

        {panel.status === 'ready' && panel.drawingKind && (
          <div className="notes-panel__hint notes-panel__hint--draw">
            <span>
              {t(
                isDragShape(panel.drawingKind)
                  ? 'notesPanel.drawHintDragActive'
                  : 'notesPanel.drawHintClicksActive',
              )}
            </span>
            <button
              type="button"
              className="notes-panel__link-button"
              onClick={panel.cancelDrawing}
            >
              {t('notesPanel.cancel')}
            </button>
          </div>
        )}

        {panel.status === 'ready' && showsProperties && panel.selectedNote && (
          <NoteProperties
            key={panel.selectedNote.id}
            note={panel.selectedNote}
            fallbackName={fallbackName(panel.selectedNote)}
            onPatch={(patch) => panel.updateNote(selectedId, patch)}
            onBack={() => panel.selectNote(null)}
            groups={panel.groups}
            onMoveToGroup={(groupId) => panel.moveNoteToGroup(selectedId, groupId)}
            isHidden={panel.hiddenIds.includes(selectedId)}
            saveStatus={panel.saveStatus}
            onToggleHidden={() => panel.toggleHidden(selectedId)}
            onLocate={() => panel.locateNote(selectedId)}
            onDelete={() => setPendingDelete({ kind: 'note', id: selectedId })}
          />
        )}

        {panel.status === 'ready' &&
          !showsProperties &&
          (panel.notes.length === 0 && (panel.hasNarrowing || panel.groups.length === 0) ? (
            <div className="notes-panel__empty">
              <p>{panel.hasNarrowing ? t('notesPanel.emptySearch') : t('notesPanel.empty')}</p>
              <div className="notes-panel__empty-actions">
                {panel.hasNarrowing ? (
                  <button
                    type="button"
                    className="notes-panel__button"
                    onClick={() => {
                      panel.setQuery('')
                      panel.resetFilters()
                    }}
                  >
                    {t('notesPanel.resetAllFilters')}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="notes-panel__button notes-panel__button--primary"
                      disabled={Boolean(panel.drawingKind)}
                      onClick={() => panel.startDrawing('Point')}
                    >
                      + {t('notesPanel.createNote')}
                    </button>
                    <button
                      type="button"
                      className="notes-panel__button"
                      onClick={panel.openImport}
                    >
                      {t('notesPanel.importButton')}
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <NoteList
              notes={panel.notes}
              groups={panel.groups}
              collapsedGroupIds={panel.collapsedGroupIds}
              hiddenIds={panel.hiddenIds}
              selectedId={panel.selectedId}
              checkedIds={panel.checkedIds}
              onCheck={panel.toggleChecked}
              onSelect={panel.selectNote}
              onToggleHidden={panel.toggleHidden}
              onLocate={panel.locateNote}
              onDelete={(noteId) => setPendingDelete({ kind: 'note', id: noteId })}
              onToggleGroup={panel.toggleGroupCollapsed}
              onRenameGroup={panel.renameGroup}
              onRecolorGroup={panel.recolorGroup}
              onRemoveGroup={(groupId) => setGroupToDelete(groupId)}
              onMoveNote={panel.moveNoteToGroup}
              onToggleGroupVisibility={panel.toggleGroupHidden}
            />
          ))}
      </div>

      {pendingDelete && (
        <ConfirmDeleteDialog
          message={
            pendingDelete.kind === 'note'
              ? t('notesPanel.confirmDeleteNote', {
                  name: pendingDeleteName,
                })
              : t('notesPanel.confirmDeleteSelected', { count: panel.checkedIds.length })
          }
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            if (pendingDelete.kind === 'note') panel.removeNote(pendingDelete.id)
            else panel.deleteChecked()
            setPendingDelete(null)
          }}
        />
      )}

      {groupToDelete && (
        <DeleteGroupDialog
          groupName={panel.groups.find((group) => group.id === groupToDelete)?.name ?? ''}
          notesCount={panel.notes.filter((note) => note.groupId === groupToDelete).length}
          onCancel={() => setGroupToDelete(null)}
          onConfirm={(mode) => {
            panel.removeGroup(groupToDelete, mode)
            setGroupToDelete(null)
          }}
        />
      )}

      {exportDialog && (
        <ExportNotesDialog
          onCancel={() => setExportDialog(null)}
          onExport={(format) => {
            panel.exportNotes(format, exportDialog.scope)
            setExportDialog(null)
          }}
        />
      )}

      {panel.importOpen && (
        <ImportNotesDialog
          fileName={panel.importFileName}
          parsed={panel.importParsed}
          selectedKeys={panel.importSelectedKeys}
          conflictsByKey={panel.importPreview?.conflictsByKey ?? {}}
          report={panel.importPreview?.report ?? null}
          error={panel.importError}
          importing={panel.importing}
          onChooseFile={(file) => {
            void panel.loadImportFile(file)
          }}
          onToggle={panel.toggleImportKey}
          onSelectAll={panel.selectAllImport}
          onCancel={panel.closeImport}
          onConfirm={panel.confirmImport}
        />
      )}

      <PanelToasts
        undo={panel.undo}
        error={panel.error}
        onUndo={panel.undoRemove}
        onDismissError={panel.clearError}
      />
    </div>
  )
}
