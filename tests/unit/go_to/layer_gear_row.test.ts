// @vitest-environment happy-dom

import { describe, expect, it } from 'vitest'
import {
  createLayerOptionElement,
  createMenuItemElement,
  GO_TO_LAYER_GEAR_CLASS,
  GO_TO_LAYER_PREVIEW_CLASS,
} from '@/lib/go_to/menu_dom'
import { GO_TO_SOURCE_NAMES, getGoToSourceDisplayName } from '@/lib/go_to_sources'

/** Подпись кнопки так, как её собирает контроллер меню: «Слой Google Maps». */
const gearLabelFor = (name: string): string => `Слой ${getGoToSourceDisplayName(name)}`

describe('кнопка настроек слоя в строке меню', () => {
  it('появляется у служб с вариантами слоя и только у них', () => {
    const row = (name: string) =>
      createMenuItemElement({ name, active: true }, '', 'ru', gearLabelFor(name))
    const plain = row('Rosreestr')
    const google = row('Google')
    const here = row('Here')
    const earth = row('GoogleEarth')
    const bing = row('Bing')
    const mapillary = row('Mapillary')
    const strava = row('Strava')

    expect(plain.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).toBeNull()
    expect(google.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(earth.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(here.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(bing.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(mapillary.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
    expect(strava.querySelector(`.${GO_TO_LAYER_GEAR_CLASS}`)).not.toBeNull()
  })

  it('берёт подпись кнопки из готовой строки, не подставляя имя само', () => {
    const google = createMenuItemElement(
      { name: 'Google', active: true },
      '',
      'ru',
      'Слой Google Maps',
    )
    const gear = google.querySelector<HTMLElement>(`.${GO_TO_LAYER_GEAR_CLASS}`)

    expect(gear?.getAttribute('aria-label')).toBe('Слой Google Maps')
  })

  it('повторяет нативную ручку настроек слоя: класс кнопки и стрелка', () => {
    const google = createMenuItemElement(
      { name: 'Google', active: true },
      '',
      'ru',
      gearLabelFor('Google'),
    )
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
    ].map((name) => createMenuItemElement({ name, active: true }, '', 'ru', gearLabelFor(name)))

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
