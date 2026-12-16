import { describe, expect, it } from 'vitest'
import { getGoToSourceDisplayName, getGoToSourceIconUrl } from '@/lib/go_to_sources'

describe('getGoToSourceDisplayName', () => {
  it('возвращает displayName известного источника', () => {
    expect(getGoToSourceDisplayName('Google')).toBe('Google Maps')
    expect(getGoToSourceDisplayName('Rosreestr')).toBe('Портал НСПД')
    expect(getGoToSourceDisplayName('Rosreestr', 'en')).toBe('NSPD Portal')
    expect(getGoToSourceDisplayName('Etomesto')).toBe('ЭтоМесто')
    expect(getGoToSourceDisplayName('Etomesto', 'en')).toBe('EtoMesto')
  })

  it('возвращает исходное имя для неизвестного источника', () => {
    expect(getGoToSourceDisplayName('Unknown')).toBe('Unknown')
  })
})

describe('getGoToSourceIconUrl', () => {
  it.each([
    '2GIS',
    'Bing',
    'Copernicus',
    'Etomesto',
    'Google',
    'GoogleEarth',
    'Here',
    'Mapillary',
    'Nakarte',
    'OpenStreetMap',
    'Retromap',
    'Rosreestr',
    'Strava',
    'Wikimapia',
  ])('отдаёт локальную SVG-иконку для %s', (name) => {
    const iconUrl = getGoToSourceIconUrl(name)
    expect(iconUrl.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true)
    expect(iconUrl).not.toContain('favicon.yandex.net')

    const svg = decodeURIComponent(iconUrl.slice(iconUrl.indexOf(',') + 1))
    expect(svg).toContain('viewBox="')
    expect(svg).toContain('<title>')
    expect(svg.length).toBeLessThan(12_000)
  })

  it('возвращает пустую строку для неизвестного источника', () => {
    expect(getGoToSourceIconUrl('Unknown')).toBe('')
  })
})

describe('GO_TO_SOURCES linkTemplate', () => {
  it('использует только HTTPS для внешних переходов', async () => {
    const { GO_TO_SOURCES } = await import('@/lib/go_to_sources')

    for (const [name, source] of Object.entries(GO_TO_SOURCES)) {
      expect(source.linkTemplate, name).toMatch(/^https:\/\//u)
    }
  })
})
