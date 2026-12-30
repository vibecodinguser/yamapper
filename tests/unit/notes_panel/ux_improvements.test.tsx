// @vitest-environment happy-dom

/**
 * Проверка UX/UI-улучшений формы «Мои заметки»:
 * - портальный ShapePicker с Escape;
 * - вертикальный стек тостов и закрытие ошибки;
 * - переименование группы без вложенного input в button;
 * - data-dragging у строки при перетаскивании;
 * - быстрые действия, статус сохранения и Escape в NoteProperties;
 * - подсветка своего цвета в ColorPicker;
 * - focus trap и возврат фокуса в диалоге;
 * - меню «Ещё» (Импорт/Экспорт) и счётчик фильтрации в шапке.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ColorPicker } from '@/components/notes_panel/ColorPicker'
import { ConfirmDeleteDialog } from '@/components/notes_panel/ConfirmDeleteDialog'
import { CreateActions } from '@/components/notes_panel/CreateActions'
import { ListToolbar } from '@/components/notes_panel/ListToolbar'
import { NoteList } from '@/components/notes_panel/NoteList'
import { NoteProperties } from '@/components/notes_panel/NoteProperties'
import { PanelHeader } from '@/components/notes_panel/PanelHeader'
import { PanelToasts } from '@/components/notes_panel/PanelToasts'
import { LocaleProvider } from '@/hooks/useLocale'
import { DEFAULT_NOTES_FILTER } from '@/lib/notes/panel/filters'
import { listProps, sampleGroup, sampleNote } from './list_props'

const wrap = (ui: React.ReactElement) => render(<LocaleProvider>{ui}</LocaleProvider>)

afterEach(() => {
  cleanup()
})

describe('UX/UI улучшения панели заметок', () => {
  it('ShapePicker рендерится в портале и закрывается по Escape', () => {
    wrap(<CreateActions drawing={false} onCreateGroup={vi.fn()} onStartDrawing={vi.fn()} />)

    const trigger = screen.getByRole('button', { name: /Заметка/ })
    fireEvent.click(trigger)

    const menu = screen.getByRole('menu')
    expect(menu.parentElement).toBe(document.body)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })

  it('PanelToasts складывает тосты в общий стек и закрывает ошибку', () => {
    const onDismissError = vi.fn()
    wrap(
      <PanelToasts
        undo={{ note: sampleNote(), geometry: { kind: 'Point', coords: [37, 55] } }}
        error="Ошибка сохранения"
        onUndo={vi.fn()}
        onDismissError={onDismissError}
      />,
    )

    const stack = document.querySelector('.notes-panel__toasts')
    expect(stack?.querySelectorAll('.notes-panel__toast')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }))
    expect(onDismissError).toHaveBeenCalledOnce()
  })

  it('GroupHeader не вкладывает input переименования внутрь button', () => {
    wrap(<NoteList {...listProps({ notes: [], groups: [sampleGroup()] })} />)

    fireEvent.click(screen.getByRole('button', { name: 'Переименовать группу' }))
    const input = screen.getByDisplayValue('Мосты')

    expect(input.closest('button')).toBeNull()
  })

  it('NoteRow выставляет data-dragging при перетаскивании и окрашивает иконку в цвет заметки', () => {
    wrap(
      <NoteList
        {...listProps({
          notes: [
            sampleNote({
              id: 'a',
              style: { ...sampleNote().style, color: '#ff8c42' },
            }),
          ],
        })}
      />,
    )

    const row = document.getElementById('nmapUploaderNotesRow-a') as HTMLElement
    expect(row.dataset.dragging).toBe('false')

    fireEvent.dragStart(row)
    expect(row.dataset.dragging).toBe('true')

    fireEvent.dragEnd(row)
    expect(row.dataset.dragging).toBe('false')

    const icon = row.querySelector('.notes-panel__row-icon') as HTMLElement
    expect(icon.style.color).toBeTruthy()
  })

  it('NoteProperties показывает быстрые действия, статус сохранения и закрывается по Escape', () => {
    const onBack = vi.fn()
    const onLocate = vi.fn()
    const onToggleHidden = vi.fn()
    const onDelete = vi.fn()

    wrap(
      <NoteProperties
        note={sampleNote()}
        fallbackName="14.11.2026 Точка"
        onPatch={vi.fn()}
        onBack={onBack}
        groups={[]}
        onMoveToGroup={vi.fn()}
        saveStatus="saved"
        onLocate={onLocate}
        onToggleHidden={onToggleHidden}
        onDelete={onDelete}
      />,
    )

    expect(screen.getByText('Сохранено')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Найти на карте' }))
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть с карты' }))
    fireEvent.click(screen.getByRole('button', { name: 'Удалить' }))

    expect(onLocate).toHaveBeenCalledOnce()
    expect(onToggleHidden).toHaveBeenCalledOnce()
    expect(onDelete).toHaveBeenCalledOnce()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onBack).toHaveBeenCalledOnce()
  })

  it('ColorPicker подсвечивает активный кастомный цвет вне палитры', () => {
    wrap(<ColorPicker value="#123456" label="Цвет" onChange={vi.fn()} />)

    const customLabel = document.querySelector('.notes-panel__color--custom') as HTMLElement
    expect(customLabel.dataset.active).toBe('true')
    expect(customLabel.style.background).toBeTruthy()
  })

  it('диалог удерживает Tab внутри и возвращает фокус после закрытия', () => {
    const trigger = document.createElement('button')
    trigger.textContent = 'Открыть'
    document.body.appendChild(trigger)
    trigger.focus()

    const { unmount } = wrap(
      <ConfirmDeleteDialog message="Удалить?" onCancel={vi.fn()} onConfirm={vi.fn()} />,
    )

    const cancelBtn = screen.getByRole('button', { name: 'Отменить' })
    const deleteBtn = screen.getByRole('button', { name: 'Удалить' })
    expect(document.activeElement).toBe(cancelBtn)

    deleteBtn.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(cancelBtn)

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(deleteBtn)

    unmount()
    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })

  it('ListToolbar открывает меню «Ещё» с Импортом и Экспортом, а PanelHeader показывает счётчик', () => {
    const onExport = vi.fn()
    wrap(
      <>
        <PanelHeader
          mode="list"
          search={{ value: 'мост', onChange: vi.fn() }}
          filteredSummary={{ shown: 2, total: 10 }}
          layout="compact"
          onToggleLayout={vi.fn()}
        />
        <ListToolbar
          hasNotes
          create={{ drawing: false, onCreateGroup: vi.fn(), onStartDrawing: vi.fn() }}
          filters={{
            filter: DEFAULT_NOTES_FILTER,
            groups: [],
            onChange: vi.fn(),
            onReset: vi.fn(),
          }}
          transfer={{ onImport: vi.fn(), onExport }}
          selection={{
            count: 0,
            groups: [],
            onSelectAll: vi.fn(),
            onClear: vi.fn(),
            onDelete: vi.fn(),
            onMoveToGroup: vi.fn(),
          }}
        />
      </>,
    )

    expect(screen.getByText('Найдено: 2 из 10')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ещё' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Экспорт' }))
    expect(onExport).toHaveBeenCalledOnce()
  })
})
