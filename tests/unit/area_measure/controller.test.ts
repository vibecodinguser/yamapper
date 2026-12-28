// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  AREA_MEASURE_BUTTON_ICON_SVG,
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

beforeEach(() => {
  document.body.innerHTML = ''
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('AreaMeasureController', () => {
  it('рисует на кнопке подпись m²', () => {
    expect(AREA_MEASURE_BUTTON_ICON_SVG).toContain('viewBox="0 0 22 22"')
    expect(AREA_MEASURE_BUTTON_ICON_SVG).toContain('>m²</text>')
    expect(AREA_MEASURE_BUTTON_ICON_SVG).not.toContain('<path')
  })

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
    expect(result?.textContent).toMatch(/^Площадь: .+ · Периметр: .+/)
    expect(result?.textContent).toContain('га')
    expect(result?.textContent).toContain('км')
    expect(controller.isActive()).toBe(true)

    controller.detachActivity(activity)
    expect(result?.textContent).toContain('Выберите объект')

    controller.toggle()
    expect(controller.isActive()).toBe(false)
    expect(surface.isConnected).toBe(true)
  })

  it('догружает соседнюю часть составного контура и суммирует площадь', async () => {
    mountRuler()
    const contourA = {
      getId: () => 'part-1',
      getGeometry: () => ({
        getType: () => 'Polygon',
        getCoordinates: () => [square(37, 55, 0.01)],
      }),
    }
    const contourB = { getId: () => 'part-2', getGeometry: () => null }
    const loadedB = {
      getId: () => 'part-2',
      getGeometry: () => ({
        getType: () => 'Polygon',
        getCoordinates: () => [square(37.02, 55, 0.01)],
      }),
    }
    const getGeoObject = vi.fn(async () => loadedB)
    const activity = {
      service: { getGeoObject },
      onViewAttrsRequest: () => ({
        contourRoleId: 'contour',
        geoObject: {
          getGeometry: () => null,
          getSlavesByRole: () => ({ getGeoObjects: () => [contourA, contourB] }),
        },
      }),
    }
    const controller = createController()
    controller.start()
    controller.toggle()
    controller.attachActivity(activity)

    const result = document.getElementById(AREA_MEASURE_RESULT_ID)
    expect(result?.textContent).toContain('га')
    await vi.waitFor(() => {
      expect(getGeoObject).toHaveBeenCalledWith({ id: 'part-2' })
      expect(result?.textContent).toContain('км²')
    })
    controller.stop()
  })

  it('догружает всю топологию большого контура, а не только видимые части', async () => {
    mountRuler()
    const lineModel = (coordinates: number[][]) => ({
      getGeometry: () => ({
        getType: () => 'LineString',
        getCoordinates: () => coordinates,
      }),
    })
    const partA = lineModel([
      [37, 55],
      [37.01, 55],
      [37.01, 55.005],
    ])
    const partB = lineModel([
      [37.01, 55.005],
      [37, 55.005],
      [37, 55],
    ])
    const contour = {
      getId: () => 'contour-1',
      getBounds: () => [37, 55, 37.01, 55.01],
      getGeometry: () => null,
    }
    const getContourTopologyByBounds = vi.fn(async () => ({
      linearElements: { getGeoObjects: () => [partA, partB] },
      isComplete: true,
    }))
    const getGeoObject = vi.fn()
    const activity = {
      service: { getContourTopologyByBounds, getGeoObject },
      onViewAttrsRequest: () => ({
        geoObject: contour,
        elementRoleId: 'part',
        elements: [partA],
        junctions: [],
      }),
    }
    const controller = createController()
    controller.start()
    controller.toggle()
    controller.attachActivity(activity)

    const result = document.getElementById(AREA_MEASURE_RESULT_ID)
    expect(result?.textContent).toContain('Выберите объект')
    await vi.waitFor(() => {
      expect(getContourTopologyByBounds).toHaveBeenCalledWith({
        id: 'contour-1',
        bbox: expect.any(Array),
      })
      expect(result?.textContent).toMatch(/^Площадь: .+ · Периметр: .+/)
    })
    expect(getGeoObject).not.toHaveBeenCalled()
    controller.stop()
  })

  it('не перехватывает клики по карте, чтобы можно было выбрать полигон', () => {
    mountRuler()
    const { activity, surface } = createActivity()
    const controller = createController()
    controller.start()
    controller.attachActivity(activity)
    controller.toggle()

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
    surface.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)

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
