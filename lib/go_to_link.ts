/**
 * Совместимый реэкспорт: единственная реализация живёт в `lib/go_to/links.ts`.
 * Модуль оставлен, потому что на него завязаны раскладка, НСПД и вид раздельного
 * экрана — им нужен только тип `MapLocation` и разбор URL.
 */

export {
  buildGoToLink,
  fillGoToLinkTemplate,
  getMapLocationFromUrl,
  type MapLocation,
  resolveGoToLinkTemplate,
  resolveMapLocationForSource,
} from '@/lib/go_to/links'
