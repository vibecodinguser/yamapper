/**
 * Быстрые ссылки раздельного вида на НСПД и ПКК Росреестра по текущему центру.
 */
import { buildGoToLink } from '@/lib/go_to/links'
import type { MapLocation } from '@/lib/go_to_link'
import { GO_TO_SOURCES } from '@/lib/go_to_sources'

export type SplitQuickLinkId = 'nspd' | 'pkk'

export type SplitQuickLinks = {
  nspd: string
  pkk: string
}

const PKK_SOURCE = {
  linkTemplate: 'https://pkk.rosreestr.ru/#/search/{zoom}/{lat}/{lon}/11',
  maxZoom: 21,
  displayName: 'ПКК Росреестра',
}

const NSPD_FALLBACK_URL =
  'https://nspd.gov.ru/map?thematic=PKK&theme_id=1&baseLayerId=36347&is_copy_url=true&active_layers=36048'
const PKK_FALLBACK_URL = 'https://pkk.rosreestr.ru/'

/** Собирает ссылки по текущему виду карты. Внешние запросы не выполняются. */
export const buildSplitQuickLinks = (location: MapLocation): SplitQuickLinks => ({
  nspd: buildGoToLink(GO_TO_SOURCES.Rosreestr, location) ?? NSPD_FALLBACK_URL,
  pkk: buildGoToLink(PKK_SOURCE, location) ?? PKK_FALLBACK_URL,
})
