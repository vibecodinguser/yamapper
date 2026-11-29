/**
 * Менеджер команд редактора НЯК: история правок и её отмена.
 *
 * Редактор не отдаёт менеджер в `attrs` активности: это поле с
 * минифицированным именем (`$KN` у топологии), которое меняется от сборки к
 * сборке. Набор методов при этом стабилен, поэтому менеджер ищется по нему.
 *
 * Модуль общий для инструментов редактора (разрез, сдвиг стрелками): им нужен
 * один и тот же приём — собрать правки в одну запись истории.
 */

/** Команда редактора: то, что кладётся в историю отмены. */
export type EditorCommand = {
  apply: () => unknown
  undo: () => unknown
  redo?: () => unknown
}

/** Менеджер команд активности: через него идёт любая правка и её отмена. */
export type EditorCommandManager = {
  apply: (command: EditorCommand) => unknown
  undo: () => unknown
  redo: () => unknown
  canUndo: () => boolean
  canRedo: () => boolean
}

const isCommandManager = (value: unknown): value is EditorCommandManager => {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.apply === 'function' &&
    typeof candidate.undo === 'function' &&
    typeof candidate.redo === 'function' &&
    typeof candidate.canUndo === 'function' &&
    typeof candidate.canRedo === 'function'
  )
}

const isCommand = (value: unknown): value is EditorCommand => {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return typeof candidate.apply === 'function' && typeof candidate.undo === 'function'
}

/**
 * Находит менеджер команд активности.
 *
 * Если подходящих полей нет или их несколько, инструмент не включается:
 * угадывать, в чью историю писать, нельзя.
 */
export const findCommandManager = (activity: object): EditorCommandManager | null => {
  let values: unknown[]
  try {
    values = Object.values(activity)
  } catch {
    return null
  }

  const found = new Set<EditorCommandManager>()
  for (const value of values) {
    if (isCommandManager(value)) found.add(value)
  }
  if (found.size !== 1) return null

  const [manager] = found
  return manager
}

/**
 * Забирает команду, которую редактор собирался применить, не применяя её.
 *
 * `onChangeElementCoords` и `onChangeCoords` сами кладут правку в историю.
 * Чтобы несколько шагов стали одной записью, на время вызова подменяем
 * `apply` менеджера: редактор собирает свою команду как обычно, а вызывающий
 * код включает её в общую команду инструмента.
 */
export const captureCommand = (
  commands: EditorCommandManager,
  run: () => unknown,
): EditorCommand | null => {
  const captured: unknown[] = []
  const target = commands as unknown as Record<string, unknown>
  const hadOwnApply = Object.hasOwn(target, 'apply')
  const ownApply = target.apply

  target.apply = (command: unknown) => {
    captured.push(command)
  }
  try {
    run()
  } catch {
    return null
  } finally {
    if (hadOwnApply) target.apply = ownApply
    else Reflect.deleteProperty(target, 'apply')
  }

  // Ноль команд — редактор отказал в правке (например, лимит вершин);
  // больше одной — порядок их применения нам неизвестен.
  const [command] = captured
  return captured.length === 1 && isCommand(command) ? command : null
}
