import '@/assets/styles/uploader.css'
import { Header } from '@/components/Header'
import { SettingsTab } from '@/components/SettingsTab'
import { useAreaMeasureButton } from '@/hooks/useAreaMeasureButton'
import { useAuth } from '@/hooks/useAuth'
import { useColorVisionScheme } from '@/hooks/useColorVisionScheme'
import { useFeedsFilter } from '@/hooks/useFeedsFilter'
import { useGoToLinks } from '@/hooks/useGoToLinks'
import { useLayersButton } from '@/hooks/useLayersButton'
import { useNotebookExportButton } from '@/hooks/useNotebookExportButton'
import { useNotesButton } from '@/hooks/useNotesButton'
import { useNspdButton } from '@/hooks/useNspdButton'
import { useObjectTracker } from '@/hooks/useObjectTracker'
import { useObjectTrackerNotifications } from '@/hooks/useObjectTrackerNotifications'
import { usePointCounter } from '@/hooks/usePointCounter'
import { useReloadAfterUpload } from '@/hooks/useReloadAfterUpload'
import { useSelectionFill } from '@/hooks/useSelectionFill'
import { useSplitViewButton } from '@/hooks/useSplitViewButton'
import { useStrokeColor } from '@/hooks/useStrokeColor'
import {
  SETTINGS_POPUP_FOCUS_NSPD,
  SETTINGS_POPUP_FOCUS_QUERY_PARAM,
} from '@/lib/settings_popup/protocol'

export const App = () => {
  const colorScheme = useColorVisionScheme()
  const selectionFill = useSelectionFill()
  const strokeColor = useStrokeColor()
  // Вход из панели не нужен: он спрашивается по месту (Блокнот, загрузка НСПД).
  // Сессия при этом восстанавливается молча, поэтому `user` для per-user
  // настройки «Перезагружать после загрузки» доступен.
  const { user } = useAuth()
  const reloadAfterUpload = useReloadAfterUpload(user?.id)
  const splitViewButton = useSplitViewButton()
  const notesButton = useNotesButton()
  const nspdButton = useNspdButton()
  const notebookExportButton = useNotebookExportButton()
  const layersButton = useLayersButton()
  const feedsFilter = useFeedsFilter()
  const pointCounter = usePointCounter()
  const areaMeasureButton = useAreaMeasureButton()
  const objectTracker = useObjectTracker()
  const objectTrackerNotifications = useObjectTrackerNotifications()
  const goToLinks = useGoToLinks()

  // Попап открыт кнопкой НСПД без доступа: подсветить строку «Разрешить доступ».
  const focusNspdAccess =
    new URLSearchParams(window.location.search).get(SETTINGS_POPUP_FOCUS_QUERY_PARAM) ===
    SETTINGS_POPUP_FOCUS_NSPD

  return (
    <div className="sidepanel-app">
      <Header />

      <main className="sidepanel-main">
        <SettingsTab
          colorScheme={colorScheme}
          selectionFill={selectionFill}
          strokeColor={strokeColor}
          reloadAfterUpload={reloadAfterUpload}
          splitViewButton={splitViewButton}
          notesButton={notesButton}
          nspdButton={nspdButton}
          notebookExportButton={notebookExportButton}
          layersButton={layersButton}
          focusNspdAccess={focusNspdAccess}
          feedsFilter={feedsFilter}
          pointCounter={pointCounter}
          areaMeasureButton={areaMeasureButton}
          objectTracker={objectTracker}
          objectTrackerNotifications={objectTrackerNotifications}
          goToLinks={goToLinks}
        />
      </main>
    </div>
  )
}
