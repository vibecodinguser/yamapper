import { LayersPanel } from '@/components/layers/LayersPanel'
import { useLayersFitHeight } from '@/hooks/useLayersFitHeight'

export const LayersPopupApp = () => {
  useLayersFitHeight()

  return (
    <main className="layers-popup-app" data-testid="layers-popup-view">
      <LayersPanel />
    </main>
  )
}
