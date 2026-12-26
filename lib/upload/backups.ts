import type { NmapIndex } from '@/lib/nmap_index'
import { uploadDiskFile } from '@/lib/yandex/disk_files'

export const UPLOAD_BACKUPS_FOLDER = 'Приложения/yamapper/backups'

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

/** Сохраняет снимок index.json до записи партии в Приложения/yamapper/backups. */
export const saveUploadBackup = async ({
  token,
  targetDate,
  batchId,
  data,
  uploadFile = uploadDiskFile,
}: {
  token: string
  targetDate?: string
  batchId: string
  data: NmapIndex
  uploadFile?: typeof uploadDiskFile
}): Promise<string> => {
  const logicalPath = buildUploadBackupPath({ targetDate, batchId })
  await uploadFile({
    logicalPath,
    token,
    body: JSON.stringify(data, null, 2),
    contentType: 'application/json',
  })
  return logicalPath
}
