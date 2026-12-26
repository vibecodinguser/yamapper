// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AREA_MEASURE_BUTTON_ID,
  AREA_MEASURE_RESULT_ID,
  AreaMeasureController,
} from '@/lib/area_measure'
import { createTranslator } from '@/lib/i18n'

const translator = createTranslator('ru')

const mountRuler = (): HTMLButtonElement => {
  const container = document.createElement('div')
  const button = document.createElement('button')
  button.className = 'nk-button nk-button_theme_air nk-button_size_xl nk-map-ruler-control-view'
  container.appendChild(button)
  document.body.appendChild(container)
  return button
}

const createController = () =>
  new AreaMeasureController({
    getTranslator: () => translator,
    getLocale: () => 'ru',
    observe: () => () => {},
  })

const square = (lon: number, lat: number, size: number): number[][] => [
  [lon, lat],
  [lon + size, lat],
  [lon + size, lat + size],
  [lon, lat + size],
  [lon, lat],
]

const createActivity = () => {
  const surface = document.createElement('div')
  surface.className = 'ymaps-2-1-79-events-pane'
  const container = document.createElement('div')
  container.appendChild(surface)
  document.body.appendChild(container)

  const map = {
    container: { getElement: () => container },
    getZoom: () => 10,
    converter: {
      pageToGlobal: (point: number[]) => [point[0], point[1]],
    },
    options: {
      get: (name: string) =>
        name === 'projection'
          ? {
              fromGlobalPixels: (point: number[]) => [point[0] / 10_000_000, point[1] / 10_000_000],
            }
          : undefined,
    },
  }
  const geoObject = {
    getGeometry: () => ({
      getType: () => 'Polygon',
      getCoordinates: () => [square(37, 55, 0.01)],
    }),
  }
  const activity = {
    onViewAttrsRequest: () => ({
      map: { getYMap: () => map },
      geoObject,
    }),
  }
  return { activity, surface }
}

const clickMap = (surface: Element, x: number, y: number, detail = 1): void => {
  surface.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y }))
  surface.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, detail }),
  )
}

beforeEach(() => {
  document.body.innerHTML = ''
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('AreaMeasureController', () => {
  it('ставит кнопку над нативной линейкой и переключает режим', () => {
    const native = mountRuler()
    const controller = createController()
    const stop = controller.start()

    const button = document.getElementById(AREA_MEASURE_BUTTON_ID)
    expect(button).not.toBeNull()
    // В списке column-reverse «над линейкой» — сразу после неё в DOM.
    expect(native.nextElementSibling).toBe(button)
    expect(button?.classList.contains('nk-button_theme_air')).toBe(true)
    expect(button?.classList.contains('nk-button_size_xl')).toBe(true)

    button?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(controller.isActive()).toBe(true)
    expect(button?.getAttribute('aria-pressed')).toBe('true')
    expect(button?.classList.contains('nk-button_checked')).toBe(true)
    const result = document.getElementById(AREA_MEASURE_RESULT_ID)
    expect(result?.hidden).toBe(false)
    expect(result?.textContent).toContain('Выберите объект')

    stop()
  })

  it('показывает площадь выбранного объекта и снимает её при закрытии', () => {
    mountRuler()
    const { activity, surface } = createActivity()
    const controller = createController()
    controller.start()
    controller.toggle()
    controller.attachActivity(activity)

    const result = document.getElementById(AREA_MEASURE_RESULT_ID)
    expect(result?.textContent).toMatch(/^Площадь: /)
    expect(result?.textContent).toContain('га')
    expect(controller.isActive()).toBe(true)

    controller.detachActivity(activity)
    expect(result?.textContent).toContain('Выберите объект')

    // Карта остаётся доступной для рисования после снятия выделения.
    controller.toggle()
    expect(controller.isActive()).toBe(false)
    expect(surface.isConnected).toBe(true)
  })

  it('измеряет область, отмеченную кликами по карте', () => {
    mountRuler()
    const { activity, surface } = createActivity()
    const controller = createController()
    controller.start()
    controller.attachActivity(activity)
    controller.toggle()

    clickMap(surface, 0, 0)
    clickMap(surface, 1000, 0)
    expect(document.getElementById(AREA_MEASURE_RESULT_ID)?.textContent).toContain(
      'Выберите объект',
    )

    clickMap(surface, 1000, 1000)
    clickMap(surface, 0, 1000)
    const result = document.getElementById(AREA_MEASURE_RESULT_ID)
    expect(result?.textContent).toMatch(/^Площадь: /)
    expect(result?.textContent).toContain('м²')

    // Второй клик двойного клика не добавляет точку, а завершает контур.
    clickMap(surface, 500, 500, 2)
    expect(result?.textContent).toMatch(/^Площадь: /)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(controller.isActive()).toBe(false)
  })

  it('скрывает кнопку по настройке и возвращает её обратно', () => {
    mountRuler()
    const controller = createController()
    controller.start()
    expect(document.getElementById(AREA_MEASURE_BUTTON_ID)).not.toBeNull()

    controller.setEnabled(false)
    expect(document.getElementById(AREA_MEASURE_BUTTON_ID)).toBeNull()

    controller.setEnabled(true)
    expect(document.getElementById(AREA_MEASURE_BUTTON_ID)).not.toBeNull()
  })
})
