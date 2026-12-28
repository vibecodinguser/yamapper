import type { NmapIndex } from '@/lib/nmap_index'
import { uploadDiskFile } from '@/lib/yandex/disk_files'
import {
  type DiskFolderItem,
  deleteDiskResource,
  listDiskFolder,
} from '@/lib/yandex/disk_resources'

export const UPLOAD_BACKUPS_FOLDER = 'Приложения/yamapper/backups'

/** Сколько последних снимков `index.json` хранится на Диске. */
export const UPLOAD_BACKUPS_KEEP = 3

const BACKUP_DATE_FOLDER_PATTERN = /^(\d{4}-\d{2}-\d{2}|no-date)$/
const BACKUP_FILE_PATTERN = /\.json$/i

const normalizeBackupPath = (value: string): string =>
  value.replace(/^disk:\//, '').replace(/^\/+|\/+$/g, '')

const parseBackupTime = (value?: string): number => {
  if (!value) return 0
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export const buildUploadBackupPath = ({
  targetDate,
  batchId,
}: {
  targetDate?: string
  batchId: string
}): string => {
  const dateFolder = targetDate?.trim() ? targetDate.trim() : 'no-date'
  return `${UPLOAD_BACKUPS_FOLDER}/${dateFolder}/${batchId}.json`
}

type BackupEntry = {
  path: string
  createdAt: number
}

type BackupFolder = {
  path: string
  items: DiskFolderItem[]
}

const isBackupFile = (item: DiskFolderItem): boolean =>
  item.type === 'file' && BACKUP_FILE_PATTERN.test(item.name.trim())

const collectUploadBackups = async ({
  token,
  listFolder,
}: {
  token: string
  listFolder: typeof listDiskFolder
}): Promise<{ entries: BackupEntry[]; folders: BackupFolder[] }> => {
  const rootItems = await listFolder({ logicalPath: UPLOAD_BACKUPS_FOLDER, token })
  const entries: BackupEntry[] = []
  const folders: BackupFolder[] = []

  for (const folder of rootItems) {
    if (folder.type !== 'dir') continue
    const folderName = folder.name.trim()
    if (!folderName || !BACKUP_DATE_FOLDER_PATTERN.test(folderName)) continue

    const folderPath = normalizeBackupPath(folder.path || `${UPLOAD_BACKUPS_FOLDER}/${folderName}`)
    const items = await listFolder({ logicalPath: folderPath, token })
    folders.push({ path: folderPath, items })

    for (const item of items) {
      if (!isBackupFile(item)) continue
      const path = normalizeBackupPath(item.path || `${folderPath}/${item.name}`)
      entries.push({
        path,
        createdAt: parseBackupTime(item.created) || parseBackupTime(item.modified),
      })
    }
  }

  return { entries, folders }
}

/**
 * Оставляет на Диске `keep` последних снимков `index.json` и удаляет старые.
 * Текущий снимок (`keepPath`) сохраняется, даже если его ещё не видно в списке.
 * Ошибки удаления не прерывают загрузку: это фоновая чистка.
 */
export const pruneUploadBackups = async ({
  token,
  keep = UPLOAD_BACKUPS_KEEP,
  keepPath,
  listFolder = listDiskFolder,
  deleteResource = deleteDiskResource,
}: {
  token: string
  keep?: number
  keepPath?: string
  listFolder?: typeof listDiskFolder
  deleteResource?: typeof deleteDiskResource
}): Promise<string[]> => {
  const limit = Math.max(1, Math.floor(keep))
  const { entries, folders } = await collectUploadBackups({ token, listFolder })

  const kept = new Set<string>()
  const currentPath = keepPath ? normalizeBackupPath(keepPath) : ''
  if (currentPath) kept.add(currentPath)

  const sorted = [...entries].sort(
    (a, b) => b.createdAt - a.createdAt || a.path.localeCompare(b.path),
  )
  for (const entry of sorted) {
    if (kept.size >= limit) break
    kept.add(entry.path)
  }

  const deleted: string[] = []
  for (const entry of sorted) {
    if (kept.has(entry.path)) continue
    try {
      await deleteResource({ logicalPath: entry.path, token })
      deleted.push(entry.path)
    } catch (error: unknown) {
      console.warn('[yamapper] failed to delete old upload backup:', entry.path, error)
    }
  }

  // Пустые папки дат после чистки не нужны: иначе их число растёт с каждой
  // загрузкой и следующий обход становится длиннее.
  for (const folder of folders) {
    if (folder.items.length === 0 || !folder.items.every(isBackupFile)) continue
    const folderEntries = folder.items.map((item) =>
      normalizeBackupPath(item.path || `${folder.path}/${item.name}`),
    )
    const allDeleted = folderEntries.every((path) => !kept.has(path) && deleted.includes(path))
    if (!allDeleted) continue
    try {
      await deleteResource({ logicalPath: folder.path, token })
    } catch (error: unknown) {
      console.warn('[yamapper] failed to delete empty upload backup folder:', folder.path, error)
    }
  }

  return deleted
}

/** Сохраняет снимок index.json до записи партии в Приложения/yamapper/backups. */
export const saveUploadBackup = async ({
  token,
  targetDate,
  batchId,
  data,
  uploadFile = uploadDiskFile,
  pruneBackups = pruneUploadBackups,
}: {
  token: string
  targetDate?: string
  batchId: string
  data: NmapIndex
  uploadFile?: typeof uploadDiskFile
  pruneBackups?: typeof pruneUploadBackups
}): Promise<string> => {
  const logicalPath = buildUploadBackupPath({ targetDate, batchId })
  await uploadFile({
    logicalPath,
    token,
    body: JSON.stringify(data, null, 2),
    contentType: 'application/json',
  })
  try {
    await pruneBackups({ token, keepPath: logicalPath })
  } catch (error: unknown) {
    console.warn('[yamapper] failed to rotate upload backups:', error)
  }
  return logicalPath
}
