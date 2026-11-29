import { browser } from 'wxt/browser'
import { logBackgroundTaskFailure } from '@/lib/background/tasks'
import { ensureFolderExists } from '@/lib/yandex/disk_folder_ops'
import { getParentLogicalPath } from '@/lib/yandex/disk_path_utils'
import { diskResourceExists, moveDiskResource } from '@/lib/yandex/disk_resources'
import { getStoredAuth } from '@/lib/yandex/storage'
import {
  LEGACY_NOTES_FOLDER,
  LEGACY_NOTES_MANIFEST_PATH,
  NOTES_FOLDER,
  NOTES_MANIFEST_PATH,
  NOTES_ROOT_FOLDER,
  type NotesStorageLocation,
  PREVIOUS_NOTES_MANIFEST_PATH,
  PREVIOUS_NOTES_ROOT_FOLDER,
  setNotesStorageLocation,
} from './paths'

/**
 * Перенос заметок на актуальное место.
 *
 * Место менялось дважды:
 *
 * 1. Раньше заметки лежали в `Приложения/Блокнот картографа Народной карты/notes`.
 *    Трекер редактора считает каждый подкаталог Блокнота треком, читает его
 *    `index.json` как данные трека и падает на манифесте заметок: в бандле
 *    трекера `Object.keys(trackData.points)` получает `undefined`. Кроме того,
 *    трек можно удалить из настроек трекера вместе со всеми заметками.
 * 2. Затем папка приложения называлась `Приложения/Nmap Uploader`. Она
 *    переименована в `Приложения/yamapper`, чтобы совпадать с названием
 *    расширения.
 *
 * Перенос — один запрос `move`: шарды, манифест, иконки и архивы едут вместе,
 * перечислять и перезагружать файлы не нужно.
 */

type NotesMigrationResult = 'none' | 'moved' | 'archived'

export type NotesMigrationClient = {
  exists: (logicalPath: string) => Promise<boolean>
  move: (from: string, to: string) => Promise<void>
  /** Создаёт родительскую папку назначения: `move` её не создаёт. */
  ensureParent: (logicalPath: string) => Promise<void>
}

type NotesMigrationPlan = {
  action: NotesMigrationResult
  from?: string
  to?: string
  /** Где продолжать сессию, если перенос не удастся. */
  fallback?: NotesStorageLocation
}

/** Решает, что делать с заметками на старых местах. Вынесено ради тестов. */
export const planNotesMigration = async (
  client: NotesMigrationClient,
  now: number = Date.now(),
): Promise<NotesMigrationPlan> => {
  const currentExists = await client.exists(NOTES_MANIFEST_PATH)
  const previousExists = await client.exists(PREVIOUS_NOTES_MANIFEST_PATH)
  const notebookExists = await client.exists(LEGACY_NOTES_MANIFEST_PATH)
  const archivePath = `${NOTES_ROOT_FOLDER}/legacy-notes-${now}`

  if (currentExists) {
    // Заметки уже на актуальном месте: старые копии — устаревшие. Их всё равно
    // надо убрать, иначе трекер продолжит видеть папку в Блокноте как трек.
    if (previousExists) {
      return { action: 'archived', from: PREVIOUS_NOTES_ROOT_FOLDER, to: archivePath }
    }
    if (notebookExists) {
      return { action: 'archived', from: LEGACY_NOTES_FOLDER, to: archivePath }
    }
    return { action: 'none' }
  }

  // Актуального места нет: переносим самую свежую копию. Папка `Nmap Uploader`
  // новее Блокнота, поэтому при наличии обеих побеждает она.
  if (previousExists) {
    return {
      action: 'moved',
      from: PREVIOUS_NOTES_ROOT_FOLDER,
      to: NOTES_ROOT_FOLDER,
      fallback: 'previous',
    }
  }
  if (notebookExists) {
    return { action: 'moved', from: LEGACY_NOTES_FOLDER, to: NOTES_FOLDER, fallback: 'notebook' }
  }
  return { action: 'none' }
}

/** Миграции по токену: повторные вызовы в рамках сессии не дублируют запросы. */
const migrationsByToken = new Map<string, Promise<NotesMigrationResult>>()

/**
 * Пользователь, для которого перенос уже выполнен.
 *
 * Background просыпается часто, и без отметки каждый запуск делал бы два
 * запроса к Диску. Отметка привязана к пользователю: при входе другим
 * аккаунтом миграция выполнится заново.
 *
 * Ключ версионирован: при переименовании папки миграция обязана выполниться
 * заново даже у тех, кто уже переезжал из Блокнота, иначе панель прочитала бы
 * пустой новый путь поверх целых данных в старой папке.
 */
export const NOTES_MIGRATION_DONE_KEY = 'notes_storage_migration_v2_done_for'

const readMigrationDoneFor = async (): Promise<string | null> => {
  try {
    const stored = await browser.storage.local.get(NOTES_MIGRATION_DONE_KEY)
    const value = stored[NOTES_MIGRATION_DONE_KEY]
    return typeof value === 'string' ? value : null
  } catch {
    return null
  }
}

const markMigrationDone = async (userId: string): Promise<void> => {
  try {
    await browser.storage.local.set({ [NOTES_MIGRATION_DONE_KEY]: userId })
  } catch (error: unknown) {
    // Отметка — оптимизация: без неё перенос просто проверится ещё раз.
    logBackgroundTaskFailure('notes migration flag', error)
  }
}

const createDiskMigrationClient = (token: string): NotesMigrationClient => ({
  exists: (logicalPath) => diskResourceExists({ logicalPath, token }),
  move: (from, to) => moveDiskResource({ from, to, token }),
  ensureParent: (logicalPath) =>
    ensureFolderExists({ path: getParentLogicalPath(logicalPath), token }),
})

const runMigration = async (client: NotesMigrationClient): Promise<NotesMigrationResult> => {
  const plan = await planNotesMigration(client)
  if (!plan.from || !plan.to) {
    return plan.action
  }

  // Запасное место выставляем до переноса: если `move` упадёт, сессия должна
  // продолжить работать там, откуда данные ещё не уехали.
  if (plan.action === 'moved' && plan.fallback) {
    setNotesStorageLocation(plan.fallback)
  }

  await client.ensureParent(plan.to)
  await client.move(plan.from, plan.to)
  return plan.action
}

/**
 * Переносит заметки, если они лежат на старом месте.
 *
 * Ошибку пробрасывает наверх: молча продолжить нельзя — чтение пойдёт по
 * новому пути и панель показала бы пустой список, хотя данные целы.
 */
export const migrateLegacyNotesFolder = async ({
  token,
  userId,
  client,
}: {
  token: string
  /** Нужен для отметки «перенос уже сделан»; в тестах не передаётся. */
  userId?: string
  /** Подменяется в тестах. */
  client?: NotesMigrationClient
}): Promise<NotesMigrationResult> => {
  const existing = migrationsByToken.get(token)
  if (existing) return existing

  if (userId && (await readMigrationDoneFor()) === userId) {
    return 'none'
  }

  const migration = runMigration(client ?? createDiskMigrationClient(token))
  migrationsByToken.set(token, migration)

  try {
    const result = await migration
    setNotesStorageLocation('current')
    if (userId) await markMigrationDone(userId)
    return result
  } catch (error: unknown) {
    // Перенос не удался: продолжаем сессию в прежней папке (её выставил
    // `runMigration`), иначе панель прочитала бы пустой новый путь поверх
    // целых данных. Неудачную попытку повторяем при следующем запуске.
    migrationsByToken.delete(token)
    throw error
  }
}

/** Запуск из background при старте: перенос не должен ждать открытия панели. */
export const migrateLegacyNotesFolderOnStartup = async (): Promise<void> => {
  try {
    const auth = await getStoredAuth()
    if (!auth) return
    await migrateLegacyNotesFolder({ token: auth.token, userId: auth.user.id })
  } catch (error: unknown) {
    logBackgroundTaskFailure('notes migration', error)
  }
}

/** Сбрасывает кэш миграций: нужен тестам и смене аккаунта. */
export const resetNotesMigrationCache = (): void => {
  migrationsByToken.clear()
}
