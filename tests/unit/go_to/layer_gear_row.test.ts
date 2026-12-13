// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import {
  createLayerOptionElement,
  createMenuItemElement,
  GO_TO_LAYER_GEAR_CLASS,
  GO_TO_LAYER_PREVIEW_CLASS,
} from '@/lib/go_to/menu_dom'
import { GO_TO_SOURCE_NAMES } from '@/lib/go_to_sources'

const ARIA_LABEL = 'Слой {name}'

describe('кнопка настроек слоя в строке меню', () => {
  it('появляется у служб с вариантами слоя и только у них', () => {
    const plain = createMenuItemElement({ name: 'Rosreestr', active: true }, '', 'ru', ARIA_LABEL)
    const google = createMenuItemElement({ name: 'Google', active: true }, '', 'ru', ARIA_LABEL)
    const here = createMenuItemElement({ name: 'Here', active: true }, '', 'ru', ARIA_LABEL)
    const earth = createMenuItemElement({ name: 'GoogleEarth', active: true }, '', 'ru', ARIA_LABEL)
    const bing = createMenuItemElement({ name: 'Bing', active: true }, '', 'ru', ARIA_LABEL)
    const mapillary = createMenuItemElement(
      { name: 'Mapillary', active: true },
      '',
      'ru',
      ARIA_LABEL,
    )
    const strava = createMenuItemElement({ name: 'Strava', active: true }, '', 'ru', ARIA_LABEL)

    expect(plain.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).toBeNull()
    expect(google.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(earth.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(here.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(bing.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(mapillary.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(strava.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
  })

  it('подставляет название службы в подпись кнопки', () => {
    const google = createMenuItemElement({ name: 'Google', active: true }, '', 'ru', ARIA_LABEL)
    const earth = createMenuItemElement({ name: 'GoogleEarth', active: true }, '', 'ru', ARIA_LABEL)
    const gearGoogle = google.querySelector<HTMLElement>(`.${GO_TO_LAYER_GEAR_CLASS}`)
    const gearEarth = earth.querySelector<HTMLElement>(`.${GO_TO_LAYER_GEAR_CLASS}`)

    expect(gearGoogle?.getAttribute('aria-label')).toBe('Слой Google Maps')
    expect(gearEarth?.getAttribute('aria-label')).toBe('Слой Google Earth')
    const here = createMenuItemElement({ name: 'Here', active: true }, '', 'ru', ARIA_LABEL)
    expect(
      here.querySelector<HTMLElement>(`.${GO_TO_LAYER_GEAR_CLASS}`)?.getAttribute('aria-label'),
    ).toBe('Слой Here Maps')
  })

  it('повторяет нативную ручку настроек слоя: класс кнопки и стрелка', () => {
    const google = createMenuItemElement({ name: 'Google', active: true }, '', 'ru', ARIA_LABEL)
    const gear = google.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)

    expect(gear?.classList.contains('nk-map-layers-control-view__layer-settings-switcher')).toBe(
      true,
    )
    expect(gear?.querySelector('.nk-icon_id_forward-small')).not.toBeNull()
  })

  it('отмечает активный слой цветной миниатюрой, как нативный попап', () => {
    const active = createLayerOptionElement({ value: 'satellite', label: 'Спутник' }, true)
    const inactive = createLayerOptionElement({ value: 'map', label: 'Карта' }, false)

    expect(active.querySelector(`.${GO_TO_LAYER_PREVIEW_CLASS} svg`)).not.toBeNull()
    expect(active.getAttribute('aria-checked')).toBe('true')
    expect(inactive.querySelector(`.${GO_TO_LAYER_PREVIEW_CLASS} svg`)).not.toBeNull()
    expect(inactive.getAttribute('aria-checked')).toBe('false')
  })

  it('не зависит от порядка строк: кнопка привязана к имени, а не к позиции', () => {
    const rows = [
      'Rosreestr',
      '2GIS',
      'Google',
      'OpenStreetMap',
      'Here',
      'GoogleEarth',
      'Bing',
      'Mapillary',
      'Strava',
    ].map((name) => createMenuItemElement({ name, active: true }, '', 'ru', ARIA_LABEL))

    const withGear = rows.filter((row) => row.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`))
    // Порядок строк в меню свой: кнопка следует за службой, а не за позицией.
    expect(withGear.map((row) => row.id)).toEqual([
      'nmapUploaderGoToLinkGoogle',
      'nmapUploaderGoToLinkHere',
      'nmapUploaderGoToLinkGoogleEarth',
      'nmapUploaderGoToLinkBing',
      'nmapUploaderGoToLinkMapillary',
      'nmapUploaderGoToLinkStrava',
    ])
    expect(withGear).toHaveLength(6)
    expect(withGear.length).toBeLessThan(GO_TO_SOURCE_NAMES.length)
  })
})
