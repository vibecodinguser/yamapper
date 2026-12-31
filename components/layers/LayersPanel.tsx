import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { browser } from 'wxt/browser'
import { useTranslate } from '@/hooks/useLocale'
import { formatFileSize } from '@/lib/file_size'
import { isAllowedFile } from '@/lib/formats'
import { buildBuiltinLayerPresets } from '@/lib/layers/builtin_presets'
import { convertFileToLayerGeometry } from '@/lib/layers/convert'
import { convertErrorKey } from '@/lib/layers/errors'
import {
  deleteLayerGeometryThroughBackground,
  listLayerGeometryInfoThroughBackground,
  saveLayerGeometryThroughBackground,
} from '@/lib/layers/geometry_bridge'
import {
  addLayerToState,
  addPresetToState,
  applyPresetToState,
  collectReferencedLocalLayerIds,
  createEmptyLayersState,
  createLayerId,
  createLayerPreset,
  createLocalLayer,
  createTileLayer,
  LAYERS_TOTAL_MAX_BYTES,
  type LayerPatch,
  type LayersState,
  moveLayerInState,
  normalizeLayersState,
  removeLayerFromState,
  removePresetFromState,
  updateLayerInState,
} from '@/lib/layers/model'
import { normalizeCadastralNumber } from '@/lib/layers/nspd_search'
import { searchNspdCadastralThroughBackground } from '@/lib/layers/nspd_search_bridge'
import { requestTileHostPermission, requestTileHostPermissions } from '@/lib/layers/permissions'
import {
  LAYERS_TILE_STATUS_REQUEST_ACTION,
  parseLayersTileStatusAction,
} from '@/lib/layers/protocol'
import { getStoredLayersState, setStoredLayersState } from '@/lib/layers/storage'
import { requestNspdApiAccess } from '@/lib/nspd/content_scripts'
import { LayerCard } from './LayerCard'
import { LocalLayerForm } from './LocalLayerForm'
import { NspdSearchForm } from './NspdSearchForm'
import { PresetsSection } from './PresetsSection'
import { type NewTileLayerInput, TileLayerForm } from './TileLayerForm'

type PresetNotice = { kind: 'saved' } | { kind: 'applied' } | { kind: 'skipped'; count: number }

const isAbortError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'AbortError' || error.message === 'Aborted')

export const LayersPanel = () => {
  const t = useTranslate()
  const builtinPresets = useMemo(() => buildBuiltinLayerPresets(t), [t])
  const [state, setState] = useState<LayersState>(createEmptyLayersState)
  const stateRef = useRef<LayersState>(state)
  const [isLoaded, setIsLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [localBusy, setLocalBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [nspdBusy, setNspdBusy] = useState(false)
  const [nspdError, setNspdError] = useState<string | null>(null)
  const [nspdNotice, setNspdNotice] = useState<string | null>(null)
  const [tileStatuses, setTileStatuses] = useState<Record<string, 'ok' | 'error'>>({})
  const [presetNotice, setPresetNotice] = useState<PresetNotice | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const mountedRef = useRef(true)

  useEffect(function trackMountedEffect() {
    mountedRef.current = true
    return function cleanup() {
      mountedRef.current = false
      abortRef.current?.abort()
    }
  }, [])

  useEffect(function loadLayersEffect() {
    let cancelled = false
    void getStoredLayersState()
      .then((stored) => {
        if (cancelled) return
        stateRef.current = stored
        setState(stored)
        setIsLoaded(true)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        console.warn('[yamapper] load layers state failed:', error)
        setLoadFailed(true)
        setIsLoaded(true)
      })
    return function cleanup() {
      cancelled = true
    }
  }, [])

  useEffect(function listenTileStatusesEffect() {
    const handleMessage = (event: MessageEvent): void => {
      const status = parseLayersTileStatusAction(event.data)
      if (!status) return
      setTileStatuses((previous) =>
        previous[status.layerId] === status.status
          ? previous
          : { ...previous, [status.layerId]: status.status },
      )
    }
    window.addEventListener('message', handleMessage)
    try {
      window.parent?.postMessage({ action: LAYERS_TILE_STATUS_REQUEST_ACTION }, '*')
    } catch {
      // Родительское окно могло быть уже закрыто
    }
    return function cleanup() {
      window.removeEventListener('message', handleMessage)
    }
  }, [])

  const commit = useCallback(function commitState(
    updater: (current: LayersState) => LayersState,
  ): LayersState {
    const next = normalizeLayersState(updater(stateRef.current))
    stateRef.current = next
    setState(next)
    void setStoredLayersState(next).catch((error: unknown) => {
      console.warn('[yamapper] save layers state failed:', error)
    })
    return next
  }, [])

  const pruneGeometry = useCallback(async function pruneGeometryForState(
    nextState: LayersState,
  ): Promise<void> {
    const referenced = collectReferencedLocalLayerIds(nextState)
    try {
      const storedIds = await listLayerGeometryInfoThroughBackground()
      for (const entry of storedIds) {
        if (!referenced.has(entry.id)) {
          await deleteLayerGeometryThroughBackground(entry.id)
        }
      }
    } catch (error: unknown) {
      console.warn('[yamapper] prune layer geometry failed:', error)
    }
  }, [])

  const handlePickFile = useCallback(
    async function handlePickFile(file: File): Promise<void> {
      setLocalError(null)
      if (!isAllowedFile(file.name)) {
        setLocalError(t('layers.errorUnsupportedFile'))
        return
      }
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      setLocalBusy(true)
      try {
        const result = await convertFileToLayerGeometry(file, { signal: controller.signal })
        if (controller.signal.aborted) return
        if (!result.ok) {
          setLocalError(
            result.code === 'CONVERT_ERROR' && result.message
              ? `${t(convertErrorKey(result.code))}: ${result.message}`
              : t(convertErrorKey(result.code)),
          )
          return
        }
        const geometryInfo = await listLayerGeometryInfoThroughBackground()
        const totalBytes = geometryInfo.reduce((sum, entry) => sum + entry.byteSize, 0)
        if (totalBytes + result.byteSize > LAYERS_TOTAL_MAX_BYTES) {
          setLocalError(`${t('layers.errorStorageLimit')} (${formatFileSize(result.byteSize)})`)
          return
        }
        const layerId = createLayerId('local')
        try {
          await saveLayerGeometryThroughBackground(layerId, result.geometry)
        } catch (error: unknown) {
          console.warn('[yamapper] save layer geometry failed:', error)
          if (!controller.signal.aborted) setLocalError(t('layers.errorSaveGeometry'))
          return
        }
        if (controller.signal.aborted) {
          await deleteLayerGeometryThroughBackground(layerId)
          return
        }
        const layer = createLocalLayer({
          id: layerId,
          name: result.suggestedName,
          sourceFileName: file.name,
          featureCount: result.featureCount,
        })
        commit((current) => addLayerToState(current, layer))
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted) return
        console.warn('[yamapper] convert layer file failed:', error)
        setLocalError(t('layers.errorConvert'))
      } finally {
        if (mountedRef.current) setLocalBusy(false)
      }
    },
    [commit, t],
  )

  const handleSearchNspd = useCallback(
    function handleSearchNspd(rawQuery: string): void {
      const cadNumber = normalizeCadastralNumber(rawQuery)
      if (!cadNumber) {
        setNspdNotice(null)
        setNspdError(t('layers.errorInvalidCadastral'))
        return
      }
      setNspdError(null)
      setNspdNotice(null)
      setNspdBusy(true)
      // Разрешение запрашиваем сразу в жесте пользователя, до любого await.
      const accessTask = requestNspdApiAccess()
      void (async function searchNspd() {
        try {
          const granted = await accessTask
          if (!mountedRef.current) return
          if (!granted) {
            setNspdError(t('layers.errorNspdPermission'))
            return
          }
          const response = await searchNspdCadastralThroughBackground(cadNumber)
          if (!mountedRef.current) return
          if (!response.ok) {
            if (response.error === 'INVALID_NUMBER') {
              setNspdError(t('layers.errorInvalidCadastral'))
            } else if (response.error === 'PERMISSION_REQUIRED') {
              setNspdError(t('layers.errorNspdPermission'))
            } else if (response.error === 'NOT_FOUND') {
              setNspdError(t('layers.nspdNotFound'))
            } else {
              setNspdError(t('layers.errorNspdSearch'))
            }
            return
          }

          const result = response.result
          const layerId = createLayerId('nspd')
          let byteSize: number
          try {
            byteSize = await saveLayerGeometryThroughBackground(layerId, result.geometry)
          } catch (error: unknown) {
            console.warn('[yamapper] save NSPD layer geometry failed:', error)
            if (mountedRef.current) setNspdError(t('layers.errorSaveGeometry'))
            return
          }
          if (!mountedRef.current) return

          const previousIds = new Set(
            stateRef.current.layers
              .filter(
                (layer) => layer.kind === 'local' && layer.sourceFileName === result.cadNumber,
              )
              .map((layer) => layer.id),
          )
          const geometryInfo = await listLayerGeometryInfoThroughBackground()
          const totalBytes = geometryInfo.reduce(
            (sum, entry) => sum + (previousIds.has(entry.id) ? 0 : entry.byteSize),
            0,
          )
          if (totalBytes + byteSize > LAYERS_TOTAL_MAX_BYTES) {
            await deleteLayerGeometryThroughBackground(layerId)
            if (mountedRef.current) {
              setNspdError(`${t('layers.errorStorageLimit')} (${formatFileSize(byteSize)})`)
            }
            return
          }

          const layer = createLocalLayer({
            id: layerId,
            name: t('layers.nspdLayerName', { number: result.cadNumber }),
            sourceFileName: result.cadNumber,
            featureCount: result.featureCount,
          })
          const next = commit((current) => {
            const withoutPrevious = {
              ...current,
              layers: current.layers.filter(
                (item) => !(item.kind === 'local' && item.sourceFileName === result.cadNumber),
              ),
            }
            return addLayerToState(withoutPrevious, layer)
          })
          void pruneGeometry(next)
          if (!mountedRef.current) return
          setNspdNotice(t('layers.nspdFound', { name: result.address ?? result.cadNumber }))
          try {
            await browser.runtime.sendMessage({
              action: 'centerMap',
              latitude: result.center[1],
              longitude: result.center[0],
              bbox: result.bbox,
            })
          } catch (error: unknown) {
            console.warn('[yamapper] center map failed:', error)
          }
        } catch (error: unknown) {
          console.warn('[yamapper] NSPD search failed:', error)
          if (mountedRef.current) setNspdError(t('layers.errorNspdSearch'))
        } finally {
          if (mountedRef.current) setNspdBusy(false)
        }
      })()
    },
    [commit, pruneGeometry, t],
  )

  const handleAddTile = useCallback(
    async function handleAddTile(input: NewTileLayerInput): Promise<void> {
      await requestTileHostPermission(input.url)
      const layer = createTileLayer(input)
      commit((current) => addLayerToState(current, layer))
    },
    [commit],
  )

  const handleChangeLayer = useCallback(
    function handleChangeLayer(layerId: string, patch: LayerPatch): void {
      commit((current) => updateLayerInState(current, layerId, patch))
    },
    [commit],
  )

  const handleMoveLayer = useCallback(
    function handleMoveLayer(layerId: string, direction: -1 | 1): void {
      commit((current) => moveLayerInState(current, layerId, direction))
    },
    [commit],
  )

  const handleRemoveLayer = useCallback(
    function handleRemoveLayer(layerId: string): void {
      const removed = stateRef.current.layers.find((layer) => layer.id === layerId)
      const next = commit((current) => removeLayerFromState(current, layerId))
      setTileStatuses((previous) => {
        if (!(layerId in previous)) return previous
        const nextStatuses = { ...previous }
        delete nextStatuses[layerId]
        return nextStatuses
      })
      if (removed?.kind === 'local') {
        void pruneGeometry(next)
      }
    },
    [commit, pruneGeometry],
  )

  const handleSavePreset = useCallback(
    function handleSavePreset(name: string): void {
      const preset = createLayerPreset(name, stateRef.current.layers)
      commit((current) => addPresetToState(current, preset))
      setPresetNotice({ kind: 'saved' })
    },
    [commit],
  )

  const handleApplyPreset = useCallback(
    async function handleApplyPreset(presetId: string): Promise<void> {
      const builtinPreset = builtinPresets.find((item) => item.id === presetId)
      const preset = builtinPreset ?? stateRef.current.presets.find((item) => item.id === presetId)
      if (!preset) return
      const tileUrls: string[] = []
      for (const layer of preset.layers) {
        if (layer.kind !== 'local') tileUrls.push(layer.url)
      }
      if (tileUrls.length > 0) {
        await requestTileHostPermissions(tileUrls)
      }
      try {
        const geometryInfo = await listLayerGeometryInfoThroughBackground()
        const availableLocalIds = new Set(geometryInfo.map((entry) => entry.id))
        const stateForApply = builtinPreset
          ? { ...stateRef.current, presets: [builtinPreset] }
          : stateRef.current
        const result = applyPresetToState(stateForApply, presetId, availableLocalIds)
        if (result.state === stateForApply) return
        const next = commit((current) =>
          builtinPreset ? { layers: result.state.layers, presets: current.presets } : result.state,
        )
        setTileStatuses({})
        if (result.skippedLocalLayers > 0) {
          setPresetNotice({ kind: 'skipped', count: result.skippedLocalLayers })
        } else {
          setPresetNotice({ kind: 'applied' })
        }
        void pruneGeometry(next)
      } catch (error: unknown) {
        console.warn('[yamapper] apply preset failed:', error)
      }
    },
    [builtinPresets, commit, pruneGeometry],
  )

  const handleDeletePreset = useCallback(
    function handleDeletePreset(presetId: string): void {
      const next = commit((current) => removePresetFromState(current, presetId))
      void pruneGeometry(next)
    },
    [commit, pruneGeometry],
  )

  let presetNoticeText: string | null = null
  if (presetNotice) {
    if (presetNotice.kind === 'saved') presetNoticeText = t('layers.presetSaved')
    else if (presetNotice.kind === 'applied') presetNoticeText = t('layers.presetApplied')
    else presetNoticeText = t('layers.presetSkipped', { count: presetNotice.count })
  }

  return (
    <div className="layers-panel">
      <h1 className="layers-title">{t('layers.title')}</h1>

      {loadFailed ? (
        <p className="layers-error" role="alert">
          {t('layers.errorLoad')}
        </p>
      ) : null}

      {!isLoaded ? (
        <p className="layers-hint">{t('layers.loading')}</p>
      ) : (
        <>
          <LocalLayerForm
            busy={localBusy}
            error={localError}
            onPickFile={(file) => void handlePickFile(file)}
          />
          <TileLayerForm onSubmit={(input) => void handleAddTile(input)} />
          <NspdSearchForm
            busy={nspdBusy}
            error={nspdError}
            notice={nspdNotice}
            onSearch={handleSearchNspd}
          />

          <section className="layers-section" aria-labelledby="layers-list-title">
            <h2 id="layers-list-title" className="layers-section__title">
              {t('layers.listTitle')}
            </h2>
            {state.layers.length === 0 ? (
              <p className="layers-hint">{t('layers.empty')}</p>
            ) : (
              <ul className="layers-list">
                {state.layers.map((layer, index) => (
                  <LayerCard
                    key={layer.id}
                    layer={layer}
                    index={index}
                    total={state.layers.length}
                    status={tileStatuses[layer.id]}
                    onChange={(patch) => handleChangeLayer(layer.id, patch)}
                    onMove={(direction) => handleMoveLayer(layer.id, direction)}
                    onRemove={() => handleRemoveLayer(layer.id)}
                  />
                ))}
              </ul>
            )}
          </section>

          <PresetsSection
            presets={state.presets}
            builtinPresets={builtinPresets}
            notice={presetNoticeText}
            onSave={handleSavePreset}
            onApply={(presetId) => void handleApplyPreset(presetId)}
            onDelete={handleDeletePreset}
          />
        </>
      )}
    </div>
  )
}
