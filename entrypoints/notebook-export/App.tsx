import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { browser } from 'wxt/browser'
import { PointDateField } from '@/components/PointDateField'
import { useAuth } from '@/hooks/useAuth'
import { useLocale } from '@/hooks/useLocale'
import { useNotebookExportFitHeight } from '@/hooks/useNotebookExportFitHeight'
import { OccupiedDatesProvider } from '@/hooks/useOccupiedDates'
import {
  displayToIso,
  formatDateDisplay,
  isValidDisplayDate,
  parseDateIso,
} from '@/lib/date_format'
import type { NmapIndex } from '@/lib/nmap_index'
import {
  buildExportFileName,
  buildNotebookCoordinateText,
  copyTextToClipboard,
  downloadTextFile,
  exportNotebookToText,
  NOTEBOOK_EXPORT_ACTION,
  NOTEBOOK_EXPORT_DATE_PARAM,
  NOTEBOOK_EXPORT_MIME_TYPES,
  NOTEBOOK_EXPORT_OBJECT_ID_PARAM,
  NOTEBOOK_EXPORT_TITLE_PARAM,
  type NotebookExportFormat,
  type NotebookIndexResponse,
  selectNotebookObjects,
} from '@/lib/notebook_export'

type NotebookExportAuth = ReturnType<typeof useAuth>

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; index: NmapIndex }
  | {
      status: 'error'
      code: 'AUTH_REQUIRED' | 'PERMISSION_REQUIRED' | 'INVALID_DATE' | 'NOT_FOUND' | 'FAILED'
      message?: string
    }

type ActionStatus = 'idle' | 'exported' | 'copySuccess' | 'copyError'

const isNotebookIndex = (value: unknown): value is NmapIndex => {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.paths === 'object' &&
    candidate.paths !== null &&
    typeof candidate.points === 'object' &&
    candidate.points !== null
  )
}

const getInitialDateValue = (): string => {
  const iso = new URLSearchParams(window.location.search).get(NOTEBOOK_EXPORT_DATE_PARAM)
  const parsed = iso ? parseDateIso(iso) : undefined
  return formatDateDisplay(parsed ?? new Date())
}

const EXPORT_FORMATS: readonly NotebookExportFormat[] = ['geojson', 'kml', 'gpx']

const NotebookExportPanel = ({ auth }: { auth: NotebookExportAuth }) => {
  const { t, locale } = useLocale()
  const { isLoggedIn, isLoggingIn, handleLogin } = auth
  const params = useMemo(() => new URLSearchParams(window.location.search), [])
  const objectId = params.get(NOTEBOOK_EXPORT_OBJECT_ID_PARAM)
  const objectTitle = params.get(NOTEBOOK_EXPORT_TITLE_PARAM)

  const [dateValue, setDateValue] = useState(getInitialDateValue)
  const [loadState, setLoadState] = useState<LoadState>({ status: 'idle' })
  const [actionStatus, setActionStatus] = useState<ActionStatus>('idle')

  const isDateValid = isValidDisplayDate(dateValue)
  const isoDate = displayToIso(dateValue)

  useEffect(
    function loadNotebookIndex() {
      if (!isLoggedIn || !isoDate) {
        setLoadState({ status: 'idle' })
        return
      }

      let cancelled = false
      setLoadState({ status: 'loading' })
      setActionStatus('idle')

      const request = browser.runtime.sendMessage({
        action: NOTEBOOK_EXPORT_ACTION,
        targetDate: isoDate,
        locale,
      }) as Promise<NotebookIndexResponse | undefined>

      void request
        .then((response) => {
          if (cancelled) return
          if (response?.ok && isNotebookIndex(response.data)) {
            setLoadState({ status: 'ready', index: response.data })
            return
          }
          if (response && !response.ok) {
            setLoadState({
              status: 'error',
              code: response.code,
              message: response.message,
            })
            return
          }
          setLoadState({ status: 'error', code: 'FAILED' })
        })
        .catch((error: unknown) => {
          if (cancelled) return
          setLoadState({
            status: 'error',
            code: 'FAILED',
            message: error instanceof Error ? error.message : String(error),
          })
        })

      return () => {
        cancelled = true
      }
    },
    [isLoggedIn, isoDate, locale],
  )

  const objects = useMemo(
    () =>
      loadState.status === 'ready'
        ? selectNotebookObjects(loadState.index, { objectId, title: objectTitle })
        : [],
    [loadState, objectId, objectTitle],
  )

  const needsAuth =
    !isLoggedIn ||
    (loadState.status === 'error' &&
      (loadState.code === 'AUTH_REQUIRED' || loadState.code === 'PERMISSION_REQUIRED'))

  const selectedObjectName = objectTitle ?? objects[0]?.name ?? objectId ?? ''

  const handleExport = (format: NotebookExportFormat): void => {
    if (loadState.status !== 'ready') return
    const text = exportNotebookToText(loadState.index, {
      format,
      objectId,
      title: objectTitle,
      collectionName: isoDate ?? undefined,
    })
    if (!text) return

    const objectName = objectId ? selectedObjectName : null
    downloadTextFile({
      fileName: buildExportFileName({ date: isoDate, format, objectName }),
      content: text,
      mimeType: NOTEBOOK_EXPORT_MIME_TYPES[format],
    })
    setActionStatus('exported')
  }

  const handleCopy = async (): Promise<void> => {
    if (loadState.status !== 'ready') return
    const text = buildNotebookCoordinateText(loadState.index, { objectId, title: objectTitle })
    if (!text) return
    const copied = await copyTextToClipboard(text)
    setActionStatus(copied ? 'copySuccess' : 'copyError')
  }

  let content: ReactNode = null
  if (needsAuth && !isDateValid) {
    content = (
      <div className="notebook-export-auth">
        <p className="notebook-export-message notebook-export-message--error">
          {t('common.invalidDateFormat')}
        </p>
      </div>
    )
  } else if (needsAuth) {
    const authMessage =
      loadState.status === 'error' && loadState.code === 'PERMISSION_REQUIRED'
        ? t('notebookExport.permissionRequired')
        : t('notebookExport.authRequired')
    content = (
      <div className="notebook-export-auth">
        <p className="notebook-export-message">{authMessage}</p>
        <button
          type="button"
          className="submit-btn--inline notebook-export-login-btn"
          disabled={isLoggingIn}
          onClick={() => void handleLogin()}
        >
          {isLoggingIn ? t('notebookExport.loggingIn') : t('notebookExport.login')}
        </button>
      </div>
    )
  } else if (!isDateValid) {
    content = (
      <p className="notebook-export-message notebook-export-message--error" role="alert">
        {t('common.invalidDateFormat')}
      </p>
    )
  } else if (loadState.status === 'loading' || loadState.status === 'idle') {
    content = <p className="notebook-export-message">{t('notebookExport.loading')}</p>
  } else if (loadState.status === 'error') {
    const message =
      loadState.code === 'NOT_FOUND' ? t('notebookExport.notFound') : t('notebookExport.loadError')
    content = (
      <p className="notebook-export-message notebook-export-message--error" role="alert">
        {message}
      </p>
    )
  } else if (objectId && objects.length === 0) {
    content = (
      <>
        <p className="notebook-export-selected">
          {t('notebookExport.selectedObject', { name: selectedObjectName })}
        </p>
        <p className="notebook-export-message notebook-export-message--error" role="alert">
          {t('notebookExport.objectNotFound')}
        </p>
      </>
    )
  } else if (objects.length === 0) {
    content = <p className="notebook-export-message">{t('notebookExport.empty')}</p>
  } else {
    content = (
      <>
        {objectId ? (
          <p className="notebook-export-selected">
            {t('notebookExport.selectedObject', { name: selectedObjectName })}
          </p>
        ) : null}
        <p className="notebook-export-summary">
          {t('notebookExport.summary', { count: objects.length })}
        </p>
        <div className="notebook-export-actions">
          {EXPORT_FORMATS.map((format) => (
            <button
              key={format}
              type="button"
              className="submit-btn--inline notebook-export-format-btn"
              onClick={() => handleExport(format)}
            >
              {format === 'geojson'
                ? t('notebookExport.exportGeoJson')
                : format === 'kml'
                  ? t('notebookExport.exportKml')
                  : t('notebookExport.exportGpx')}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="submit-btn--outline notebook-export-copy-btn"
          onClick={() => void handleCopy()}
        >
          {t('notebookExport.copyCoordinates')}
        </button>
        {actionStatus !== 'idle' ? (
          <p
            className={
              actionStatus === 'copyError'
                ? 'notebook-export-status notebook-export-status--error'
                : 'notebook-export-status'
            }
            role="status"
          >
            {actionStatus === 'exported'
              ? t('notebookExport.exported')
              : actionStatus === 'copySuccess'
                ? t('notebookExport.copySuccess')
                : t('notebookExport.copyError')}
          </p>
        ) : null}
      </>
    )
  }

  return (
    <section className="notebook-export-panel" aria-label={t('notebookExport.title')}>
      <h2 className="notebook-export-title">{t('notebookExport.title')}</h2>
      <div className="coords-row--polygon notebook-export-date">
        <PointDateField
          id="notebook_export_date"
          value={dateValue}
          disabled={isLoggingIn}
          invalid={!isDateValid}
          syncTrackerDate={false}
          onChange={setDateValue}
        />
      </div>
      {content}
    </section>
  )
}

export const NotebookExportApp = () => {
  const auth = useAuth()
  useNotebookExportFitHeight()

  return (
    <main className="notebook-export-popup-app" data-testid="notebook-export-view">
      <OccupiedDatesProvider isLoggedIn={auth.isLoggedIn}>
        <NotebookExportPanel auth={auth} />
      </OccupiedDatesProvider>
    </main>
  )
}
