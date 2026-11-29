import { YANDEX_DISK_FOLDER } from '@/lib/yandex/constants'

/**
 * Пути заметок на Яндекс.Диске.
 *
 * Заметки живут в собственной папке приложения, а не внутри папки Блокнота
 * картографа. Причина: трекер редактора считает каждый подкаталог Блокнота
 * треком и читает его `index.json` как данные трека. Манифест заметок в этой
 * роли ломал отрисовку слоя трекера (`Object.keys(undefined)` в его бандле),
 * а сам трек можно было удалить прямо из настроек трекера.
 */
export const NOTES_ROOT_FOLDER = 'Приложения/yamapper'
export const NOTES_FOLDER = `${NOTES_ROOT_FOLDER}/notes`
export const NOTES_MANIFEST_PATH = `${NOTES_FOLDER}/index.json`
export const NOTES_GEOMETRY_FOLDER = `${NOTES_FOLDER}/geometry`
const NOTES_ICONS_FOLDER = `${NOTES_FOLDER}/icons`

/**
 * Прежнее имя папки приложения — до переименования в `yamapper`.
 *
 * Оставлено для миграции: у тех, кто уже пользовался заметками, данные лежат
 * здесь, и папка целиком переезжает на новое имя. Переносить только `notes`
 * нельзя: рядом лежат архивы `legacy-notes-*` из прошлой миграции.
 */
export const PREVIOUS_NOTES_ROOT_FOLDER = 'Приложения/Nmap Uploader'
export const PREVIOUS_NOTES_FOLDER = `${PREVIOUS_NOTES_ROOT_FOLDER}/notes`
export const PREVIOUS_NOTES_MANIFEST_PATH = `${PREVIOUS_NOTES_FOLDER}/index.json`
const PREVIOUS_NOTES_GEOMETRY_FOLDER = `${PREVIOUS_NOTES_FOLDER}/geometry`
const PREVIOUS_NOTES_ICONS_FOLDER = `${PREVIOUS_NOTES_FOLDER}/icons`

/**
 * Самое старое место заметок — внутри папки Блокнота.
 *
 * Оставлено для миграции и как запасной вариант: если перенос не удался,
 * сессия продолжает работать здесь, чтобы не показать пустой список поверх
 * целых данных. Трекер при этом продолжает видеть папку как трек `notes`.
 */
export const LEGACY_NOTES_FOLDER = `${YANDEX_DISK_FOLDER}/notes`
export const LEGACY_NOTES_MANIFEST_PATH = `${LEGACY_NOTES_FOLDER}/index.json`
const LEGACY_NOTES_GEOMETRY_FOLDER = `${LEGACY_NOTES_FOLDER}/geometry`
const LEGACY_NOTES_ICONS_FOLDER = `${LEGACY_NOTES_FOLDER}/icons`

/**
 * Где сейчас лежат заметки этой сессии.
 *
 * `previous` и `notebook` — запасные места на случай, когда перенос на новое
 * имя не удался: читать и писать продолжаем там, где данные уже есть.
 */
export type NotesStorageLocation = 'current' | 'previous' | 'notebook'

let storageLocation: NotesStorageLocation = 'current'

/** Переключает сессию на прежнее место, если перенос не удался. */
export const setNotesStorageLocation = (location: NotesStorageLocation): void => {
  storageLocation = location
}

const manifestPathByLocation = (): string => {
  switch (storageLocation) {
    case 'previous':
      return PREVIOUS_NOTES_MANIFEST_PATH
    case 'notebook':
      return LEGACY_NOTES_MANIFEST_PATH
    default:
      return NOTES_MANIFEST_PATH
  }
}

const geometryFolderByLocation = (): string => {
  switch (storageLocation) {
    case 'previous':
      return PREVIOUS_NOTES_GEOMETRY_FOLDER
    case 'notebook':
      return LEGACY_NOTES_GEOMETRY_FOLDER
    default:
      return NOTES_GEOMETRY_FOLDER
  }
}

const iconsFolderByLocation = (): string => {
  switch (storageLocation) {
    case 'previous':
      return PREVIOUS_NOTES_ICONS_FOLDER
    case 'notebook':
      return LEGACY_NOTES_ICONS_FOLDER
    default:
      return NOTES_ICONS_FOLDER
  }
}

export const notesManifestPath = (): string => manifestPathByLocation()

export const notesShardPath = (shardId: string): string =>
  `${geometryFolderByLocation()}/${shardId}.json`

export const notesIconsFolder = (): string => iconsFolderByLocation()
