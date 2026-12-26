import { PoligonTab } from '@/components/PoligonTab'
import { useAuth } from '@/hooks/useAuth'
import { useFileUpload } from '@/hooks/useFileUpload'
import { OccupiedDatesProvider } from '@/hooks/useOccupiedDates'
import { usePolygonUploadFitHeight } from '@/hooks/usePolygonUploadFitHeight'

export const PolygonUploadApp = () => {
  const { isLoggingIn, isLoggedIn, refreshUser, handleLogin } = useAuth()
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

  const handleRequireAuth = async (): Promise<void> => {
    if (!isLoggingIn) {
      await handleLogin()
    }
  }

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
        />
      </OccupiedDatesProvider>
    </main>
  )
}
