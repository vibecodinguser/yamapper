import { useCallback } from 'react'
import { browser } from 'wxt/browser'
import { PoligonTab } from '@/components/PoligonTab'
import { useAuth } from '@/hooks/useAuth'
import { useFileUpload } from '@/hooks/useFileUpload'
import { OccupiedDatesProvider } from '@/hooks/useOccupiedDates'
import { usePolygonUploadFitHeight } from '@/hooks/usePolygonUploadFitHeight'
import { useReloadAfterUpload } from '@/hooks/useReloadAfterUpload'
import { RELOAD_EDITOR_PAGE_ACTION } from '@/lib/reload_editor_page'
import { requestYandexAccess } from '@/lib/yandex/disk_settings'

export const PolygonUploadApp = () => {
  const { user, isLoggingIn, isLoggedIn, refreshUser, handleLogin } = useAuth()
  const reloadAfterUpload = useReloadAfterUpload(user?.id)
  const {
    isUploading,
    progress,
    uploadStatus,
    currentFileName,
    performUpload,
    cancelUpload,
    undoLastUpload,
    resetUpload,
    lastBatch,
    isUndoing,
  } = useFileUpload({
    onAuthenticated: refreshUser,
  })
  usePolygonUploadFitHeight()

  const handleRequireAuth = useCallback(async (): Promise<void> => {
    if (!isLoggingIn) {
      await handleLogin()
    }
  }, [handleLogin, isLoggingIn])

  const handleReloadMap = useCallback((): void => {
    void browser.runtime.sendMessage({ action: RELOAD_EDITOR_PAGE_ACTION }).catch(() => {})
  }, [])

  const handleGrantDiskAccess = useCallback(async (): Promise<void> => {
    const granted = await requestYandexAccess()
    if (granted) {
      await refreshUser()
    }
  }, [refreshUser])

  return (
    <main className="polygon-upload-popup-app" data-testid="polygon-upload-view">
      <OccupiedDatesProvider isLoggedIn={isLoggedIn}>
        <PoligonTab
          isUploading={isUploading}
          progress={progress}
          currentFileName={currentFileName}
          uploadStatus={uploadStatus}
          isLoggedIn={isLoggedIn}
          onRequireAuth={handleRequireAuth}
          onUpload={performUpload}
          onCancelUpload={cancelUpload}
          onResetUpload={resetUpload}
          lastBatch={lastBatch}
          isUndoing={isUndoing}
          onUndoLastUpload={undoLastUpload}
          onReloadMap={!reloadAfterUpload.isEnabled ? handleReloadMap : undefined}
          onGrantDiskAccess={handleGrantDiskAccess}
        />
      </OccupiedDatesProvider>
    </main>
  )
}
