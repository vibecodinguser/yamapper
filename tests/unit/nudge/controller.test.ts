// @vitest-environment happy-dom

/**
 * Кнопка и клавиатура инструмента сдвига.
 *
 * Редактор НЯК подменяется активностью с тем же контрактом. Проверяем то, что
 * видит пользователь: кнопку в тулбаре, её состояния, реакцию на стрелки и
 * уборку при закрытии редактора.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTranslator } from '@/lib/i18n'
import {
  findNativeMoveButton,
  NUDGE_BUTTON_ID,
  NUDGE_ICON_SVG,
  NUDGE_STATE_ATTR,
  NudgeController,
} from '@/lib/nudge'
import { createFakeActivity, type FakeActivityParams, LINE } from './fake_editor'

const translator = createTranslator('ru')

/**
 * Тулбар редактора. По умолчанию в нём есть нативная кнопка перемещения
 * (`nk-icon_id_drag`) — инструмент показывается только рядом с ней.
 */
const mountToolbar = ({ nativeMove = true }: { nativeMove?: boolean } = {}): HTMLElement => {
  const toolbar = document.createElement('div')
  toolbar.className = 'nk-on-map-toolbar'
  document.body.appendChild(toolbar)

  if (nativeMove) {
    const nativeButton = document.createElement('button')
    nativeButton.className =
      'nk-button nk-button_theme_air nk-button_size_xl nk-on-map-toolbar__item'
    const nativeIcon = document.createElement('span')
    nativeIcon.className = 'nk-icon nk-icon_id_drag nk-icon_align_auto'
    nativeButton.appendChild(nativeIcon)
    toolbar.appendChild(nativeButton)
  }

  return toolbar
}

const getButton = (): HTMLButtonElement | null =>
  document.getElementById(NUDGE_BUTTON_ID) as HTMLButtonElement | null

const getState = (): string | null => document.documentElement.getAttribute(NUDGE_STATE_ATTR)

/** Сравнение координат с допуском: проекция переводит градусы туда и обратно. */
const expectLineCloseTo = (actual: unknown, expected: number[][]): void => {
  const points = actual as number[][]
  expect(points).toHaveLength(expected.length)
  points.forEach((point, index) => {
    expect(point).toHaveLength(expected[index].length)
    point.forEach((value, axis) => {
      expect(value).toBeCloseTo(expected[index][axis], 9)
    })
  })
}

const press = (key: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  document.dispatchEvent(event)
  return event
}

const release = (key: string): void => {
  document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
}

type FakeOptions = FakeActivityParams

const createController = (options: FakeOptions = {}) => {
  const fake = createFakeActivity(options)
  const onMessage = vi.fn()
  const controller = new NudgeController({
    getTranslator: () => translator,
    onMessage,
    observe: () => () => {},
  })
  return { controller, onMessage, ...fake }
}

beforeEach(() => {
  document.body.innerHTML = ''
  document.documentElement.removeAttribute(NUDGE_STATE_ATTR)
})

afterEach(() => {
  document.body.innerHTML = ''
  document.documentElement.removeAttribute(NUDGE_STATE_ATTR)
  vi.restoreAllMocks()
})

describe('кнопка сдвига', () => {
  it('одевается в нативные классы тулбара и получает доступное имя', () => {
    mountToolbar()
    const { controller, activity } = createController()
    controller.attachActivity(activity)

    const button = getButton()
    expect(button).not.toBeNull()
    expect(button?.classList.contains('nk-button')).toBe(true)
    expect(button?.classList.contains('nk-button_theme_air')).toBe(true)
    expect(button?.classList.contains('nk-button_size_xl')).toBe(true)
    expect(button?.classList.contains('nk-on-map-toolbar__item')).toBe(true)
    expect(button?.getAttribute('aria-label')).toBe('Перемещение стрелками')
    expect(button?.getAttribute('aria-pressed')).toBe('true')
    expect(button?.classList.contains('nk-button_checked')).toBe(true)
    expect(button?.innerHTML).toContain('svg')
  })

  it('рисует свой крест из стрелок: нативной иконки перемещения нет', () => {
    expect(NUDGE_ICON_SVG).toContain('viewBox="0 0 22 22"')
    expect(NUDGE_ICON_SVG).toContain('M11 2 8 6')
    // Заливка наследуется от `nk-icon`: обводку хост перебивает своим `fill`.
    expect(NUDGE_ICON_SVG).not.toContain('stroke=')
  })

  it('встаёт после нативной кнопки перемещения по иконке drag', () => {
    const toolbar = mountToolbar()
    const nativeButton = findNativeMoveButton(toolbar)
    expect(nativeButton).not.toBeNull()

    const { controller, activity } = createController()
    controller.attachActivity(activity)

    expect(getButton()?.previousElementSibling).toBe(nativeButton)
  })

  it('находит нативную кнопку по подписи, если иконки нет', () => {
    const toolbar = mountToolbar({ nativeMove: false })
    const nativeButton = document.createElement('button')
    nativeButton.className = 'nk-button nk-on-map-toolbar__item'
    nativeButton.setAttribute('aria-label', 'Перемещение объектов')
    toolbar.appendChild(nativeButton)

    expect(findNativeMoveButton(toolbar)).toBe(nativeButton)
  })

  it('не показывается, если у объекта нет нативного режима перетаскивания', () => {
    // Контур из нескольких частей: редактор свою кнопку `drag` не показывает,
    // и наша была бы предложением того, чего у объекта нет.
    mountToolbar({ nativeMove: false })
    const { controller, activity } = createController()

    expect(controller.attachActivity(activity)).toBe(true)
    expect(getButton()).toBeNull()
    expect(getState()).toBe('disabled:no-native')
  })

  it('не считает нативной нашу же кнопку', () => {
    const toolbar = mountToolbar()
    const { controller, activity } = createController()
    controller.attachActivity(activity)

    // Наша кнопка стоит в тулбаре, но нативной остаётся только `drag`.
    expect(
      findNativeMoveButton(toolbar)?.querySelector('[class*="nk-icon_id_drag"]'),
    ).not.toBeNull()
    expect(findNativeMoveButton(toolbar)).not.toBe(getButton())
  })

  it('убирает кнопку, когда нативная кнопка перестала появляться', async () => {
    // Части контура догрузились и стали многочастными: нативная `drag`
    // пропала, значит и нашей быть не должно.
    const toolbar = mountToolbar()
    const { controller, activity } = createController()
    const stop = controller.start()
    controller.attachActivity(activity)
    expect(getButton()).not.toBeNull()

    findNativeMoveButton(toolbar)?.remove()
    document.body.appendChild(document.createElement('div'))

    await vi.waitFor(() => expect(getButton()).toBeNull())
    expect(getState()).toBe('disabled:no-native')

    stop()
  })

  it('включена по умолчанию, но выключается кнопкой и остаётся выключенной', async () => {
    mountToolbar()
    const { controller, activity } = createController()
    const stop = controller.start()
    controller.attachActivity(activity)

    expect(getButton()?.classList.contains('nk-button_checked')).toBe(true)
    expect(getButton()?.getAttribute('aria-pressed')).toBe('true')

    controller.toggle()
    expect(getButton()?.classList.contains('nk-button_checked')).toBe(false)
    expect(getButton()?.getAttribute('aria-pressed')).toBe('false')

    // Перерисовка тулбара не должна снова включать режим за пользователя.
    document.body.appendChild(document.createElement('div'))
    expect(getButton()?.getAttribute('aria-pressed')).toBe('false')

    controller.toggle()
    expect(getButton()?.classList.contains('nk-button_checked')).toBe(true)
    expect(getButton()?.getAttribute('aria-pressed')).toBe('true')
    stop()
  })

  it('без менеджера команд кнопка есть, но неактивна', () => {
    mountToolbar()
    const { controller, activity } = createController({ withoutCommandManager: true })

    expect(controller.attachActivity(activity)).toBe(false)

    expect(getButton()?.disabled).toBe(true)
    expect(getButton()?.getAttribute('aria-disabled')).toBe('true')
    expect(getState()).toBe('disabled:commands')
  })

  it('готовая кнопка сообщает, сколько частей двигать', () => {
    mountToolbar()
    const { controller, activity } = createController()
    controller.attachActivity(activity)

    expect(getState()).toBe('ready:1')
    expect(getButton()?.disabled).toBe(false)
  })

  it('включается, даже если у объекта контура нет своей геометрии', () => {
    // Контейнер контура бросает из `getGeometry()`: своей геометрии у него нет.
    // Разбор не должен из-за этого терять активность целиком.
    mountToolbar()
    const { controller, activity } = createController({ throwingObjectGeometry: true })

    expect(controller.attachActivity(activity)).toBe(true)
    expect(getState()).toBe('ready:1')
    expect(getButton()?.disabled).toBe(false)
  })

  it('включается, когда части контура догрузились позже', async () => {
    // На старте топологии `elements` пуст, части приходят асинхронно.
    mountToolbar()
    const { controller, activity, addElement } = createController({
      elements: [],
      throwingObjectGeometry: true,
    })
    const stop = controller.start()

    controller.attachActivity(activity)
    expect(getButton()).toBeNull()

    addElement({ id: 'el-1', coordinates: LINE })
    // Перерисовка интерфейса редактора: наблюдатель за мутациями DOM.
    document.body.appendChild(document.createElement('div'))

    await vi.waitFor(() => expect(getButton()).not.toBeNull())
    expect(getState()).toBe('ready:1')
    expect(getButton()?.disabled).toBe(false)

    stop()
  })

  it('не включается, пока двигать нечего', () => {
    mountToolbar()
    const { controller, activity } = createController({ withoutCommandManager: true })
    controller.attachActivity(activity)

    controller.toggle()

    expect(getButton()?.classList.contains('nk-button_checked')).toBe(false)
  })

  it('выбирает того кандидата, которым можно двигать, а не просто с частями', () => {
    // Контейнер объекта может отдать части, но не обработчик правки. Такой
    // кандидат не должен вытеснять настоящий редактор и гасить кнопку.
    mountToolbar()
    const broken = createFakeActivity({ withoutChangeHandler: true })
    const working = createFakeActivity()
    const controller = new NudgeController({
      getTranslator: () => translator,
      observe: () => () => {},
    })

    controller.attachActivity(broken.activity)
    expect(getState()).toBe('disabled:no-handler')
    expect(getButton()?.disabled).toBe(true)

    controller.attachActivity(working.activity)
    expect(getState()).toBe('ready:1')
    expect(getButton()?.disabled).toBe(false)
  })

  it('убирается при закрытии редактора', () => {
    mountToolbar()
    const { controller, activity } = createController()
    controller.attachActivity(activity)
    expect(getButton()).not.toBeNull()

    controller.detachActivity(activity)

    expect(getButton()).toBeNull()
    expect(getState()).toBe('idle')
  })

  it('не реагирует на остановку чужой активности', () => {
    mountToolbar()
    const { controller, activity } = createController()
    controller.attachActivity(activity)

    controller.detachActivity({})

    expect(getButton()).not.toBeNull()
  })
})

describe('стрелки', () => {
  const setup = (options: FakeOptions = {}) => {
    mountToolbar()
    const fake = createController(options)
    fake.controller.attachActivity(fake.activity)
    return fake
  }

  it('двигают объект и пишут серию одной записью на отпускании', () => {
    const { commands, parts } = setup()

    const event = press('ArrowRight')
    expect(event.defaultPrevented).toBe(true)
    expectLineCloseTo(
      parts()['el-1'],
      LINE.map(([lat, lng]) => [lat, lng + 1e-6]),
    )
    expect(commands.depth).toBe(0)

    release('ArrowRight')
    expect(commands.depth).toBe(1)
  })

  it('Shift двигает на десять пикселей', () => {
    const { parts } = setup()

    press('ArrowDown', { shiftKey: true })
    release('ArrowDown')

    expectLineCloseTo(
      parts()['el-1'],
      LINE.map(([lat, lng]) => [lat + 10e-6, lng]),
    )
  })

  it('удержание копит сдвиг в одной серии', () => {
    const { commands, parts } = setup()

    press('ArrowRight')
    press('ArrowRight', { repeat: true })
    press('ArrowRight', { repeat: true })
    release('ArrowRight')

    expectLineCloseTo(
      parts()['el-1'],
      LINE.map(([lat, lng]) => [lat, lng + 3e-6]),
    )
    expect(commands.depth).toBe(1)
  })

  it('не двигают, пока режим выключен', () => {
    mountToolbar()
    const { controller, activity, parts, commands } = createController()
    controller.attachActivity(activity)
    controller.toggle()

    press('ArrowRight')
    release('ArrowRight')

    expect(parts()).toEqual({ 'el-1': LINE })
    expect(commands.depth).toBe(0)
  })

  it('Esc выключает режим и не даёт редактору прервать правку', () => {
    setup()

    const event = press('Escape')

    // У редактора Esc — «прервать редактирование» с диалогом; в режиме сдвига
    // он должен только выключать режим.
    expect(event.defaultPrevented).toBe(true)
    expect(getButton()?.classList.contains('nk-button_checked')).toBe(false)
  })

  it('не двигают объект из поля ввода', () => {
    const { parts } = setup()
    const input = document.createElement('input')
    document.body.appendChild(input)

    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    })
    input.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(parts()).toEqual({ 'el-1': LINE })
  })

  it('не двигают объект, пока открыто меню', () => {
    const { parts } = setup()
    const menu = document.createElement('div')
    menu.setAttribute('role', 'menu')
    document.body.appendChild(menu)
    // В happy-dom нет раскладки: видимость меню задаётся явно.
    vi.spyOn(menu, 'getClientRects').mockReturnValue([
      { width: 100, height: 40 },
    ] as unknown as DOMRectList)

    press('ArrowRight')

    expect(parts()).toEqual({ 'el-1': LINE })
  })

  it('скрытая модалка и пустое меню расширения стрелки не блокируют', () => {
    // В редакторе всегда есть `nk-modal` с `display: none` и пустые
    // контейнеры меню: проверять один атрибут `hidden` нельзя.
    const { parts } = setup()
    const modal = document.createElement('div')
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-hidden', 'true')
    modal.style.display = 'none'
    const emptyMenu = document.createElement('div')
    emptyMenu.setAttribute('role', 'menu')
    document.body.append(modal, emptyMenu)

    press('ArrowRight')
    release('ArrowRight')

    expectLineCloseTo(
      parts()['el-1'],
      LINE.map(([lat, lng]) => [lat, lng + 1e-6]),
    )
  })

  it('не перехватывают системные сокращения', () => {
    const { parts } = setup()

    const event = press('ArrowRight', { ctrlKey: true })

    expect(event.defaultPrevented).toBe(false)
    expect(parts()).toEqual({ 'el-1': LINE })
  })

  it('не двигают, если выделен текст', () => {
    const { parts } = setup()
    const selection = window.getSelection()
    if (!selection) return
    const text = document.createElement('p')
    text.textContent = 'выделение'
    document.body.appendChild(text)
    selection.selectAllChildren(text)

    press('ArrowRight')

    expect(parts()).toEqual({ 'el-1': LINE })
    selection.removeAllRanges()
  })

  it('подсказка показывается один раз и только после первого сдвига стрелками', () => {
    const { controller, onMessage } = setup()
    const hints = () => onMessage.mock.calls.filter(([text]) => text.includes('Стрелки'))

    expect(hints()).toHaveLength(0)

    press('ArrowRight')
    release('ArrowRight')
    expect(hints()).toHaveLength(1)

    press('ArrowRight')
    release('ArrowRight')
    controller.toggle()
    controller.toggle()
    expect(hints()).toHaveLength(1)
  })

  it('сообщает об отказе редактора', () => {
    const { onMessage, commands, parts } = setup({ rejectChanges: true })

    press('ArrowRight')
    release('ArrowRight')

    expect(onMessage).toHaveBeenCalledWith('Редактор не принял сдвиг')
    expect(parts()).toEqual({ 'el-1': LINE })
    expect(commands.depth).toBe(0)
  })
})

describe('перехват активностей редактора', () => {
  it('стартует и помечает состояние для диагностики', () => {
    const controller = new NudgeController({
      getTranslator: () => translator,
      observe: () => () => {},
    })

    const stop = controller.start()
    expect(getState()).toBe('hooked:0')

    stop()
    expect(getState()).toBeNull()
  })

  it('ловит активность через переданный наблюдатель', () => {
    mountToolbar()
    const fake = createFakeActivity()
    const controller = new NudgeController({
      getTranslator: () => translator,
      observe: (_global, _chunk, onModule) => {
        onModule({ A: fake.activity.constructor }, '17574')
        return () => {}
      },
    })

    const stop = controller.start()
    fake.activity.start()

    expect(getButton()).not.toBeNull()
    stop()
  })
})
