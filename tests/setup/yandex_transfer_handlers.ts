import { HttpResponse, http } from 'msw'
import {
  AVATAR_API,
  AVATAR_PNG,
  addBackupUpload,
  DISK_API,
  getIndexJsonBody,
  getRequestSearchParam,
  getTokenFromAuth,
  isExpiredToken,
  MOCK_BACKUP_UPLOADER,
  MOCK_INDEX_DOWNLOADER,
  MOCK_INDEX_TEMP_UPLOADER,
  MOCK_INDEX_UPLOADER,
  normalizeDiskPath,
  seedIndexJson,
  setPendingTempIndexBody,
  takePendingTempIndexBody,
} from './yandex_mock_state'

function handleDiskResourcesDownloadGet({ request }: { request: Request }) {
  let response: Response = new HttpResponse(null, { status: 404 })
  const path = getRequestSearchParam(request, 'path')

  if (path) {
    const normalizedDownloadPath = normalizeDiskPath(path)
    const indexBody = getIndexJsonBody()
    if (normalizedDownloadPath.endsWith('/index.json') && indexBody) {
      response = HttpResponse.json({ href: MOCK_INDEX_DOWNLOADER })
    }
  }

  return response
}

function handleMockIndexDownloadGet() {
  let response: Response
  const indexBody = getIndexJsonBody()

  if (indexBody) {
    response = HttpResponse.json(indexBody)
  } else {
    response = new HttpResponse(null, { status: 404 })
  }

  return response
}

function handleDiskResourcesUploadGet({ request }: { request: Request }) {
  let response: Response
  const token = getTokenFromAuth(request)

  if (isExpiredToken(token)) {
    response = new HttpResponse(null, { status: 401 })
  } else {
    const path = getRequestSearchParam(request, 'path')
    if (path) {
      const normalizedUploadPath = normalizeDiskPath(path)
      if (normalizedUploadPath.endsWith('/index.json')) {
        response = HttpResponse.json({ href: MOCK_INDEX_UPLOADER })
      } else if (normalizedUploadPath.endsWith('.json.tmp')) {
        response = HttpResponse.json({ href: MOCK_INDEX_TEMP_UPLOADER })
      } else if (normalizedUploadPath.includes('/yamapper/backups/')) {
        response = HttpResponse.json({ href: MOCK_BACKUP_UPLOADER })
      } else {
        response = new HttpResponse(null, { status: 400 })
      }
    } else {
      response = new HttpResponse(null, { status: 400 })
    }
  }

  return response
}

async function handleMockIndexUploadPut({ request }: { request: Request }) {
  const body = (await request.json()) as Record<string, unknown>
  seedIndexJson(body)
  return new HttpResponse(null, { status: 201 })
}

async function handleMockTempIndexUploadPut({ request }: { request: Request }) {
  const body = (await request.json()) as Record<string, unknown>
  setPendingTempIndexBody(body)
  return new HttpResponse(null, { status: 201 })
}

async function handleMockBackupUploadPut({ request }: { request: Request }) {
  addBackupUpload(await request.text())
  return new HttpResponse(null, { status: 201 })
}

function handleDiskResourcesMovePost({ request }: { request: Request }) {
  const token = getTokenFromAuth(request)
  if (isExpiredToken(token)) {
    return new HttpResponse(null, { status: 401 })
  }
  const to = getRequestSearchParam(request, 'path')
  if (!to) {
    return new HttpResponse(null, { status: 400 })
  }
  const normalizedTo = normalizeDiskPath(to)
  if (normalizedTo.endsWith('/index.json')) {
    const body = takePendingTempIndexBody()
    if (!body) {
      return new HttpResponse(null, { status: 409 })
    }
    seedIndexJson(body)
  }
  return new HttpResponse(null, { status: 201 })
}

function handleAvatarGet() {
  return new HttpResponse(AVATAR_PNG, {
    headers: { 'Content-Type': 'image/png' },
  })
}

export const yandexTransferHandlers = [
  http.get(`${DISK_API}/resources/download`, handleDiskResourcesDownloadGet),
  http.get(MOCK_INDEX_DOWNLOADER, handleMockIndexDownloadGet),
  http.get(`${DISK_API}/resources/upload`, handleDiskResourcesUploadGet),
  http.put(MOCK_INDEX_UPLOADER, handleMockIndexUploadPut),
  http.put(MOCK_INDEX_TEMP_UPLOADER, handleMockTempIndexUploadPut),
  http.put(MOCK_BACKUP_UPLOADER, handleMockBackupUploadPut),
  http.post(`${DISK_API}/resources/move`, handleDiskResourcesMovePost),
  http.get(AVATAR_API, handleAvatarGet),
]
