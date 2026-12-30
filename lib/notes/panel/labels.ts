import type { Locale } from '@/lib/i18n'
import type { NoteKind } from '../model/types'

/**
 * Ключ перевода для названия вида заметки.
 *
 * Вид хранится в модели как `Point | Line | …`, а ключи локализации —
 * `notesPanel.kindPoint`: сопоставление нужно и свойствам, и автоимени, и
 * списку, поэтому живёт в одном месте.
 */
type KindLabelKey =
  | 'notesPanel.kindPoint'
  | 'notesPanel.kindLine'
  | 'notesPanel.kindPolygon'
  | 'notesPanel.kindSquare'
  | 'notesPanel.kindCircle'

export const kindLabelKey = (kind: NoteKind): KindLabelKey =>
  `notesPanel.kind${kind}` as KindLabelKey

const PALETTE_COLOR_LABELS: Record<string, { ru: string; en: string }> = {
  '#e96b7c': { ru: 'Розовый', en: 'Rose' },
  '#f25767': { ru: 'Красный', en: 'Red' },
  '#ff8c42': { ru: 'Оранжевый', en: 'Orange' },
  '#ffb020': { ru: 'Янтарный', en: 'Amber' },
  '#c2b400': { ru: 'Оливковый', en: 'Olive' },
  '#5aa845': { ru: 'Зелёный', en: 'Green' },
  '#2f9e6e': { ru: 'Изумрудный', en: 'Emerald' },
  '#1a8cff': { ru: 'Синий', en: 'Blue' },
  '#4f6dd6': { ru: 'Индиго', en: 'Indigo' },
  '#8a5cd6': { ru: 'Фиолетовый', en: 'Purple' },
  '#c44fa0': { ru: 'Пурпурный', en: 'Magenta' },
  '#7a7a7a': { ru: 'Серый', en: 'Gray' },
}

export const colorLabel = (hex: string, locale: Locale): string => {
  const entry = PALETTE_COLOR_LABELS[hex.toLowerCase()]
  return entry ? entry[locale] : hex
}

const BUILTIN_ICON_LABELS: Record<string, { ru: string; en: string }> = {
  'map-pin': { ru: 'Метка', en: 'Map pin' },
  flag: { ru: 'Флаг', en: 'Flag' },
  home: { ru: 'Дом', en: 'Home' },
  'building-2': { ru: 'Здание', en: 'Building' },
  landmark: { ru: 'Достопримечательность', en: 'Landmark' },
  store: { ru: 'Магазин', en: 'Store' },
  hospital: { ru: 'Больница', en: 'Hospital' },
  school: { ru: 'Школа', en: 'School' },
  church: { ru: 'Церковь', en: 'Church' },
  factory: { ru: 'Завод', en: 'Factory' },
  fuel: { ru: 'АЗС', en: 'Fuel station' },
  'parking-square': { ru: 'Парковка', en: 'Parking' },
  utensils: { ru: 'Кафе', en: 'Restaurant' },
  hotel: { ru: 'Гостиница', en: 'Hotel' },
  'tree-pine': { ru: 'Ель', en: 'Pine tree' },
  trees: { ru: 'Деревья', en: 'Trees' },
  mountain: { ru: 'Гора', en: 'Mountain' },
  waves: { ru: 'Вода', en: 'Water' },
  anchor: { ru: 'Причал', en: 'Anchor' },
  ship: { ru: 'Судно', en: 'Ship' },
  plane: { ru: 'Аэропорт', en: 'Plane' },
  'train-front': { ru: 'Поезд', en: 'Train' },
  bus: { ru: 'Автобус', en: 'Bus' },
  car: { ru: 'Автомобиль', en: 'Car' },
  bike: { ru: 'Велосипед', en: 'Bike' },
  'person-standing': { ru: 'Пешеход', en: 'Pedestrian' },
  camera: { ru: 'Фото', en: 'Camera' },
  cross: { ru: 'Крест', en: 'Cross' },
  star: { ru: 'Звезда', en: 'Star' },
  'triangle-alert': { ru: 'Предупреждение', en: 'Warning' },
  info: { ru: 'Информация', en: 'Info' },
  construction: { ru: 'Стройка', en: 'Construction' },
  droplets: { ru: 'Источник', en: 'Water drops' },
  zap: { ru: 'Электричество', en: 'Electricity' },
  'radio-tower': { ru: 'Вышка связи', en: 'Radio tower' },
  route: { ru: 'Маршрут', en: 'Route' },
  hammer: { ru: 'Ремонт', en: 'Hammer' },
  wrench: { ru: 'Сервис', en: 'Wrench' },
  shield: { ru: 'Охрана', en: 'Shield' },
  leaf: { ru: 'Природа', en: 'Leaf' },
  fish: { ru: 'Рыбалка', en: 'Fish' },
}

export const iconLabel = (id: string, locale: Locale): string => {
  const entry = BUILTIN_ICON_LABELS[id]
  return entry ? entry[locale] : id
}
