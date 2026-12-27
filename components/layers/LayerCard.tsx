import { useTranslate } from '@/hooks/useLocale'
import type { Layer, LayerPatch } from '@/lib/layers/model'

type LayerCardProps = {
  layer: Layer
  index: number
  total: number
  status?: 'ok' | 'error'
  onChange: (patch: LayerPatch) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}

const kindBadgeKey = (layer: Layer) => {
  if (layer.kind === 'local') return 'layers.localBadge' as const
  if (layer.kind === 'xyz') return 'layers.xyzBadge' as const
  return 'layers.wmsBadge' as const
}

export const LayerCard = ({
  layer,
  index,
  total,
  status,
  onChange,
  onMove,
  onRemove,
}: LayerCardProps) => {
  const t = useTranslate()
  const isLocal = layer.kind === 'local'
  const isFirst = index === 0
  const isLast = index === total - 1

  const handleOpacityChange = (value: number): void => {
    onChange({ opacity: value / 100 })
  }

  return (
    <li className="layers-card" data-layer-id={layer.id} data-layer-kind={layer.kind}>
      <div className="layers-card__header">
        <label className="layers-card__visibility">
          <input
            type="checkbox"
            checked={layer.visible}
            aria-label={t('layers.visibleAria', { name: layer.name })}
            onChange={(event) => onChange({ visible: event.target.checked })}
          />
        </label>
        <div className="layers-card__titles">
          <span className="layers-card__name">{layer.name}</span>
          <span className="layers-card__meta">
            <span className="layers-card__badge">{t(kindBadgeKey(layer))}</span>
            {isLocal ? (
              <span>{t('layers.featureCount', { count: layer.featureCount })}</span>
            ) : null}
          </span>
        </div>
        <div className="layers-card__actions">
          <button
            type="button"
            className="layers-icon-btn"
            aria-label={t('layers.moveUpAria', { name: layer.name })}
            title={t('layers.moveUpAria', { name: layer.name })}
            disabled={isFirst}
            onClick={() => onMove(-1)}
          >
            ↑
          </button>
          <button
            type="button"
            className="layers-icon-btn"
            aria-label={t('layers.moveDownAria', { name: layer.name })}
            title={t('layers.moveDownAria', { name: layer.name })}
            disabled={isLast}
            onClick={() => onMove(1)}
          >
            ↓
          </button>
          <button
            type="button"
            className="layers-icon-btn layers-icon-btn--danger"
            aria-label={t('layers.removeAria', { name: layer.name })}
            title={t('layers.removeAria', { name: layer.name })}
            onClick={onRemove}
          >
            ×
          </button>
        </div>
      </div>

      <div className="layers-card__control">
        <label className="layers-field layers-field--compact">
          <span className="layers-field__label">
            {t('layers.opacityLabel')} · {Math.round(layer.opacity * 100)}%
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(layer.opacity * 100)}
            aria-label={t('layers.opacityAria', { name: layer.name })}
            onChange={(event) => handleOpacityChange(Number(event.target.value))}
          />
        </label>
      </div>

      {isLocal ? (
        <div className="layers-card__style">
          <label className="layers-field layers-field--color">
            <span className="layers-field__label">{t('layers.styleColorLabel')}</span>
            <input
              type="color"
              value={layer.style.color}
              aria-label={t('layers.styleColorAria', { name: layer.name })}
              onChange={(event) =>
                onChange({ style: { ...layer.style, color: event.target.value } })
              }
            />
          </label>
          <label className="layers-field layers-field--compact">
            <span className="layers-field__label">
              {t('layers.strokeWidthLabel')} · {layer.style.strokeWidth}
            </span>
            <input
              type="range"
              min={1}
              max={12}
              step={1}
              value={layer.style.strokeWidth}
              onChange={(event) =>
                onChange({
                  style: { ...layer.style, strokeWidth: Number(event.target.value) },
                })
              }
            />
          </label>
          <label className="layers-field layers-field--compact">
            <span className="layers-field__label">
              {t('layers.fillOpacityLabel')} · {Math.round(layer.style.fillOpacity * 100)}%
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(layer.style.fillOpacity * 100)}
              onChange={(event) =>
                onChange({
                  style: { ...layer.style, fillOpacity: Number(event.target.value) / 100 },
                })
              }
            />
          </label>
        </div>
      ) : null}

      {!isLocal && layer.visible ? (
        <p
          className={`layers-card__status${
            status === 'error' ? ' layers-card__status--error' : ''
          }`}
          role="status"
        >
          {status === 'error'
            ? t('layers.tileStatusError')
            : status === 'ok'
              ? t('layers.tileStatusOk')
              : t('layers.tileStatusLoading')}
        </p>
      ) : null}
    </li>
  )
}
