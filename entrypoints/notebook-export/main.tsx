import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import '@/assets/styles/uploader.css'
import '@/assets/styles/notebook_export_popup.css'
import { LocaleProvider } from '@/hooks/useLocale'
import { initColorVisionScheme } from '@/lib/color_vision_scheme'
import { initNativeLocaleBridge } from '@/lib/locale_bootstrap'
import { applyThemeTo, initNativeThemeBridge, observeTheme } from '@/lib/theme_bootstrap'
import { NotebookExportApp } from './App'

initNativeThemeBridge()
initColorVisionScheme()
observeTheme((isDark) => {
  applyThemeTo(document.documentElement, isDark)
})
initNativeLocaleBridge()

const root = document.getElementById('root')
if (!root) {
  throw new Error('Root element not found')
}

const app = (
  <StrictMode>
    <LocaleProvider>
      <NotebookExportApp />
    </LocaleProvider>
  </StrictMode>
)

ReactDOM.createRoot(root).render(app)
