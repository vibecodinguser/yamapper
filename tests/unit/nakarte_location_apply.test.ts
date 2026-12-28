import { describe, expect, it } from 'vitest'
import { YAMAPPER_MSG_SOURCE } from '@/lib/go_to_map_sync'
import { parseApplySettingsMessage, parseSetLocationMessage } from '@/lib/nakarte_location_apply'

describe('parseSetLocationMessage', () => {
  it('разбирает set_location от родительской панели', () => {
    const location = parseSetLocationMessage({
      source: YAMAPPER_MSG_SOURCE,
      type: 'set_location',
      location: { longitude: 37.6, latitude: 55.7, zoom: 14.8 },
    })

    expect(location).toEqual({
      longitude: 37.6,
      latitude: 55.7,
      zoom: 14.8,
    })
  })

  it('возвращает null для чужих сообщений', () => {
    expect(
      parseSetLocationMessage({ source: 'other', type: 'set_location', location: null }),
    ).toBeNull()
  })
})

describe('parseApplySettingsMessage', () => {
  it('разбирает apply_settings и санитизирует настройки', () => {
    expect(
      parseApplySettingsMessage({
        source: YAMAPPER_MSG_SOURCE,
        type: 'apply_settings',
        settings: '#m=10/55/37&l=Otm/Y',
      }),
    ).toBe('l=Otm/Y')
  })

  it('возвращает null для чужих сообщений и пустых настроек', () => {
    expect(
      parseApplySettingsMessage({ source: 'other', type: 'apply_settings', settings: 'l=Y' }),
    ).toBeNull()
    expect(
      parseApplySettingsMessage({
        source: YAMAPPER_MSG_SOURCE,
        type: 'apply_settings',
        settings: 'm=1/2/3',
      }),
    ).toBeNull()
    expect(
      parseApplySettingsMessage({ source: YAMAPPER_MSG_SOURCE, type: 'apply_settings' }),
    ).toBeNull()
  })
})
