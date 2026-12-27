import { describe, expect, it } from 'vitest'
import { createClipboardEditorBridge } from '@/lib/geometry_clipboard/editor_bridge'
import { createFakeEditor, LINE, LINE_TWO, partsFrom } from './fake_editor'

describe('geometry_clipboard/editor_bridge', () => {
  it('копирует части контура и простую геометрию', () => {
    const contour = createFakeEditor({ elements: [{ id: 'el-1', coordinates: LINE }] })
    const contourBridge = createClipboardEditorBridge(contour.activity)
    expect(contourBridge?.getScope()).toBe('elements')
    expect(contourBridge?.canCopy()).toBe(true)
    expect(contourBridge?.getParts()).toEqual(partsFrom(LINE))

    const object = createFakeEditor({ geometry: { coordinates: [37.5, 55.7], type: 'Point' } })
    const objectBridge = createClipboardEditorBridge(object.activity)
    expect(objectBridge?.getScope()).toBe('geometry')
    expect(objectBridge?.getParts()).toEqual([{ coordinates: [[37.5, 55.7]], name: null }])
  })

  it('вставляет части в контур новыми элементами одной командой undo', () => {
    const editor = createFakeEditor()
    const bridge = createClipboardEditorBridge(editor.activity)
    expect(bridge?.canPaste()).toBe(true)

    const result = bridge?.applyPaste(partsFrom(LINE_TWO, LINE))
    expect(result).toBe('ok')
    expect(editor.drawnIds()).toEqual(['el-1', 'new-1', 'new-2'])
    expect(editor.relation.get().map((item) => item.getId())).toEqual(['new-1', 'new-2'])
    expect(editor.watched.size).toBe(3)
    expect(editor.commands.depth).toBe(1)

    editor.commands.undo()
    expect(editor.drawnIds()).toEqual(['el-1'])
    expect(editor.relation.get()).toEqual([])
    expect(editor.watched.size).toBe(1)

    editor.commands.redo()
    expect(editor.drawnIds()).toEqual(['el-1', 'new-1', 'new-2'])
  })

  it('вставляет буфер со сдвигом в метрах', () => {
    const editor = createFakeEditor()
    const bridge = createClipboardEditorBridge(editor.activity)
    bridge?.applyPaste(partsFrom(LINE_TWO), { dx: 0, dy: 1000 })

    const added = editor.drawnCoords()['new-1'] as number[][]
    expect(added[0][1]).toBeGreaterThan(LINE_TWO[0][1])
    expect(added[0][0]).toBeCloseTo(LINE_TWO[0][0], 6)
  })

  it('дублирует только контур и не конфликтует с исходными id', () => {
    const editor = createFakeEditor()
    const bridge = createClipboardEditorBridge(editor.activity)
    expect(bridge?.canDuplicate()).toBe(true)

    expect(bridge?.applyDuplicate()).toBe('ok')
    expect(editor.drawnIds()).toEqual(['el-1', 'new-1'])
    expect(editor.drawnCoords()['new-1']).toEqual(LINE)
    expect(editor.commands.depth).toBe(1)
  })

  it('сдвигает все части контура одной записью истории', () => {
    const editor = createFakeEditor({
      elements: [
        { id: 'el-1', coordinates: LINE },
        { id: 'el-2', coordinates: LINE_TWO },
      ],
    })
    const bridge = createClipboardEditorBridge(editor.activity)
    expect(bridge?.canShift()).toBe(true)

    expect(bridge?.applyShift({ dx: 0, dy: 1000 })).toBe('ok')
    expect(editor.commands.depth).toBe(1)
    expect((editor.drawnCoords()['el-1'] as number[][])[0][1]).toBeGreaterThan(LINE[0][1])
    expect((editor.drawnCoords()['el-2'] as number[][])[0][1]).toBeGreaterThan(LINE_TWO[0][1])

    editor.commands.undo()
    expect(editor.drawnCoords()['el-1']).toEqual(LINE)
    expect(editor.drawnCoords()['el-2']).toEqual(LINE_TWO)
  })

  it('сдвигает и заменяет простую геометрию через onChangeCoords', () => {
    const editor = createFakeEditor({ geometry: { coordinates: LINE } })
    const bridge = createClipboardEditorBridge(editor.activity)

    expect(bridge?.applyShift({ dx: 0, dy: 1000 })).toBe('ok')
    expect((editor.objectCoords() as number[][])[0][1]).toBeGreaterThan(LINE[0][1])
    expect(editor.commands.depth).toBe(1)
    editor.commands.undo()
    expect(editor.objectCoords()).toEqual(LINE)

    expect(bridge?.applyPaste(partsFrom(LINE_TWO))).toBe('ok')
    expect(editor.objectCoords()).toEqual(LINE_TWO)
    expect(editor.commands.depth).toBe(1)
  })

  it('откатывает всю вставку при ошибке хоста', () => {
    const editor = createFakeEditor()
    // Первый элемент добавляется, на втором коллекция падает.
    editor.collection.failOnAddCount = 1
    const bridge = createClipboardEditorBridge(editor.activity)

    const result = bridge?.applyPaste(partsFrom(LINE_TWO, LINE))
    expect(result).toBe('failed')
    expect(editor.drawnIds()).toEqual(['el-1'])
    expect(editor.relation.get()).toEqual([])
    expect(editor.watched.size).toBe(1)
  })

  it('не применяет частичный сдвиг, если хост отклонил одну часть', () => {
    const editor = createFakeEditor({
      elements: [
        { id: 'el-1', coordinates: LINE },
        { id: 'el-2', coordinates: LINE_TWO },
      ],
      rejectSecondChange: true,
    })
    const bridge = createClipboardEditorBridge(editor.activity)

    expect(bridge?.applyShift({ dx: 0, dy: 1000 })).toBe('failed')
    expect(editor.drawnCoords()['el-1']).toEqual(LINE)
    expect(editor.drawnCoords()['el-2']).toEqual(LINE_TWO)
    expect(editor.commands.depth).toBe(0)
  })

  it('недоступен без менеджера команд', () => {
    const editor = createFakeEditor({ withoutCommandManager: true })
    const bridge = createClipboardEditorBridge(editor.activity)

    expect(bridge?.canPaste()).toBe(false)
    expect(bridge?.canDuplicate()).toBe(false)
    expect(bridge?.canShift()).toBe(false)
    expect(bridge?.applyPaste(partsFrom(LINE_TWO))).toBe('unavailable')
  })
})
