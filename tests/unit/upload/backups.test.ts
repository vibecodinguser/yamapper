import { describe, expect, it, vi } from 'vitest'
import { createNmapOutputTemplate } from '@/lib/nmap_index'
import {
  buildUploadBackupPath,
  pruneUploadBackups,
  saveUploadBackup,
  UPLOAD_BACKUPS_FOLDER,
  UPLOAD_BACKUPS_KEEP,
} from '@/lib/upload/backups'
import type { DiskFolderItem } from '@/lib/yandex/disk_resources'

const fileItem = (
  folder: string,
  name: string,
  created: string,
  type: 'file' | 'dir' = 'file',
): DiskFolderItem => ({
  name,
  path: `${folder}/${name}`,
  type,
  created,
})

const folderItem = (name: string): DiskFolderItem => ({
  name,
  path: `${UPLOAD_BACKUPS_FOLDER}/${name}`,
  type: 'dir',
})

describe('ротация резервных копий index.json', () => {
  it('оставляет три последних снимка и удаляет старые вместе с опустевшими папками', async () => {
    const folders: Record<string, DiskFolderItem[]> = {
      [UPLOAD_BACKUPS_FOLDER]: [
        folderItem('2026-12-24'),
        folderItem('2026-12-25'),
        folderItem('2026-12-26'),
      ],
      [`${UPLOAD_BACKUPS_FOLDER}/2026-12-24`]: [
        fileItem(`${UPLOAD_BACKUPS_FOLDER}/2026-12-24`, 'a.json', '2026-12-24T10:00:00Z'),
      ],
      [`${UPLOAD_BACKUPS_FOLDER}/2026-12-25`]: [
        fileItem(`${UPLOAD_BACKUPS_FOLDER}/2026-12-25`, 'b.json', '2026-12-25T10:00:00Z'),
        fileItem(`${UPLOAD_BACKUPS_FOLDER}/2026-12-25`, 'c.json', '2026-12-25T12:00:00Z'),
      ],
      [`${UPLOAD_BACKUPS_FOLDER}/2026-12-26`]: [
        fileItem(`${UPLOAD_BACKUPS_FOLDER}/2026-12-26`, 'd.json', '2026-12-26T10:00:00Z'),
        fileItem(`${UPLOAD_BACKUPS_FOLDER}/2026-12-26`, 'e.json', '2026-12-26T12:00:00Z'),
      ],
    }
    const listFolder = vi.fn(async ({ logicalPath }: { logicalPath: string }) => {
      return folders[logicalPath] ?? []
    })
    const deleteResource = vi.fn(async (_input: { logicalPath: string; token: string }) => true)

    const deleted = await pruneUploadBackups({
      token: 'token',
      keepPath: `${UPLOAD_BACKUPS_FOLDER}/2026-12-26/e.json`,
      listFolder,
      deleteResource,
    })

    expect(UPLOAD_BACKUPS_KEEP).toBe(3)
    expect(deleted).toEqual([
      `${UPLOAD_BACKUPS_FOLDER}/2026-12-25/b.json`,
      `${UPLOAD_BACKUPS_FOLDER}/2026-12-24/a.json`,
    ])
    expect(deleteResource.mock.calls.map((call) => call[0].logicalPath)).toEqual([
      `${UPLOAD_BACKUPS_FOLDER}/2026-12-25/b.json`,
      `${UPLOAD_BACKUPS_FOLDER}/2026-12-24/a.json`,
      `${UPLOAD_BACKUPS_FOLDER}/2026-12-24`,
    ])
  })

  it('сохраняет только что созданный снимок, даже если его ещё нет в списке', async () => {
    const listFolder = vi.fn(async ({ logicalPath }: { logicalPath: string }) => {
      if (logicalPath !== UPLOAD_BACKUPS_FOLDER) return []
      return [folderItem('2026-12-26')]
    })
    const folderFiles = [
      fileItem(`${UPLOAD_BACKUPS_FOLDER}/2026-12-26`, 'a.json', '2026-12-26T10:00:00Z'),
      fileItem(`${UPLOAD_BACKUPS_FOLDER}/2026-12-26`, 'b.json', '2026-12-26T11:00:00Z'),
      fileItem(`${UPLOAD_BACKUPS_FOLDER}/2026-12-26`, 'c.json', '2026-12-26T12:00:00Z'),
    ]
    listFolder.mockImplementation(async ({ logicalPath }: { logicalPath: string }) => {
      if (logicalPath === UPLOAD_BACKUPS_FOLDER) return [folderItem('2026-12-26')]
      if (logicalPath === `${UPLOAD_BACKUPS_FOLDER}/2026-12-26`) return folderFiles
      return []
    })
    const deleteResource = vi.fn(async () => true)

    const deleted = await pruneUploadBackups({
      token: 'token',
      keepPath: `${UPLOAD_BACKUPS_FOLDER}/2026-12-26/new.json`,
      listFolder,
      deleteResource,
    })

    expect(deleted).toEqual([`${UPLOAD_BACKUPS_FOLDER}/2026-12-26/a.json`])
  })

  it('не прерывает загрузку, если чистка не удалась', async () => {
    const uploadFile = vi.fn(async () => {})
    const pruneBackups = vi.fn(async () => {
      throw new Error('disk down')
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const path = await saveUploadBackup({
      token: 'token',
      targetDate: '2026-12-26',
      batchId: 'batch-1',
      data: createNmapOutputTemplate(),
      uploadFile,
      pruneBackups,
    })

    expect(path).toBe(buildUploadBackupPath({ targetDate: '2026-12-26', batchId: 'batch-1' }))
    expect(uploadFile).toHaveBeenCalledTimes(1)
    expect(pruneBackups).toHaveBeenCalledWith({ token: 'token', keepPath: path })
    expect(warn).toHaveBeenCalled()
  })
})
