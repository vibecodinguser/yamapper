import { describe, expect, it } from 'vitest'
import { buildSplitQuickLinks } from '@/lib/go_to_split_view/quick_links'

describe('быстрые ссылки раздельного вида', () => {
  it('строит ссылки НСПД и ПКК по текущему центру', () => {
    const links = buildSplitQuickLinks({ longitude: 37.61, latitude: 55.75, zoom: 16 })
    expect(links.nspd).toContain('https://nspd.gov.ru/map?')
    expect(links.nspd).toContain('zoom=16')
    expect(links.pkk).toContain('https://pkk.rosreestr.ru/#/search/16/55.75/37.61/11')
  })

  it('меняет ссылки вместе с положением карты', () => {
    const first = buildSplitQuickLinks({ longitude: 37.61, latitude: 55.75, zoom: 16 })
    const second = buildSplitQuickLinks({ longitude: 39.18, latitude: 44.97, zoom: 12 })
    expect(first.pkk).not.toBe(second.pkk)
    expect(second.pkk).toContain('/12/44.97/39.18/11')
  })
})
