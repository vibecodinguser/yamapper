import { useId, useState } from 'react'
import { useLocale } from '@/hooks/useLocale'
import type { MassOperationsState } from '@/hooks/useMassOperations'
import type { MassOperationKind } from '@/lib/geometry_clipboard'

type MassOperationsSectionProps = {
  operations: MassOperationsState
}

const parseOffset = (raw: string): number => {
  const normalized = raw.trim().replace(',', '.')
  if (!normalized) return 0
  const value = Number(normalized)
  return Number.isFinite(value) ? value : Number.NaN
}

/** Массовые операции с партией загрузки: сдвиг, дублирование, вставка, отмена. */
export const MassOperationsSection = ({ operations }: MassOperationsSectionProps) => {
  const { t } = useLocale()
  const titleId = useId()
  const dxId = useId()
  const dyId = useId()
  const [dx, setDx] = useState('')
  const [dy, setDy] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const running = operations.runningAction
  const busy = running !== null

  const kindLabel = (kind: MassOperationKind): string => {
    if (kind === 'shift') return t('massOps.kindShift')
    if (kind === 'duplicate') return t('massOps.kindDuplicate')
    return t('massOps.kindPaste')
  }

  const readOffsets = (requireNonZero: boolean): { dx: number; dy: number } | null => {
    const parsedDx = parseOffset(dx)
    const parsedDy = parseOffset(dy)
    if (
      !Number.isFinite(parsedDx) ||
      !Number.isFinite(parsedDy) ||
      (requireNonZero && parsedDx === 0 && parsedDy === 0)
    ) {
      setLocalError(t('massOps.invalidShift'))
      return null
    }
    setLocalError(null)
    return { dx: parsedDx, dy: parsedDy }
  }

  const handleShift = (): void => {
    const offsets = readOffsets(true)
    if (!offsets) return
    void operations.shift(offsets.dx, offsets.dy)
  }

  const handleDuplicate = (): void => {
    const offsets = readOffsets(false)
    if (!offsets) return
    void operations.duplicate(offsets.dx, offsets.dy)
  }

  const handlePaste = (): void => {
    const offsets = readOffsets(false)
    if (!offsets) return
    void operations.paste(offsets.dx, offsets.dy)
  }

  const message = localError ?? operations.status?.message ?? null
  const messageLevel = localError ? 'error' : (operations.status?.level ?? 'info')

  return (
    <section className="upload-mass-ops" aria-labelledby={titleId}>
      <p className="upload-mass-ops-title" id={titleId}>
        {t('massOps.title')}
      </p>
      <div className="upload-mass-ops-fields">
        <div className="upload-mass-ops-field">
          <label htmlFor={dxId}>{t('clipboard.shiftDx')}</label>
          <input
            id={dxId}
            type="number"
            step="any"
            inputMode="decimal"
            autoComplete="off"
            value={dx}
            disabled={busy}
            onChange={(event) => setDx(event.target.value)}
          />
        </div>
        <div className="upload-mass-ops-field">
          <label htmlFor={dyId}>{t('clipboard.shiftDy')}</label>
          <input
            id={dyId}
            type="number"
            step="any"
            inputMode="decimal"
            autoComplete="off"
            value={dy}
            disabled={busy}
            onChange={(event) => setDy(event.target.value)}
          />
        </div>
      </div>
      <div className="upload-mass-ops-actions">
        <button
          type="button"
          className="submit-btn--outline upload-mass-ops-btn"
          disabled={busy}
          onClick={handleShift}
        >
          {running === 'shift' ? t('massOps.busy') : t('massOps.shiftButton')}
        </button>
        <button
          type="button"
          className="submit-btn--outline upload-mass-ops-btn"
          disabled={busy}
          onClick={handleDuplicate}
        >
          {running === 'duplicate' ? t('massOps.busy') : t('massOps.duplicateButton')}
        </button>
        <button
          type="button"
          className="submit-btn--outline upload-mass-ops-btn"
          disabled={busy || !operations.hasClipboard}
          onClick={handlePaste}
        >
          {running === 'paste' ? t('massOps.busy') : t('massOps.pasteButton')}
        </button>
      </div>
      {operations.lastOperation ? (
        <p className="upload-mass-ops-last">
          {t('massOps.lastOperationInfo', {
            kind: kindLabel(operations.lastOperation.kind),
            count: operations.lastOperation.affectedCount,
          })}
        </p>
      ) : null}
      {operations.lastOperation ? (
        <button
          type="button"
          className="submit-btn--outline upload-mass-ops-btn"
          disabled={busy}
          onClick={() => void operations.undo()}
        >
          {running === 'undo' ? t('massOps.undoing') : t('massOps.undoButton')}
        </button>
      ) : null}
      {message ? (
        <p
          className={`upload-mass-ops-message upload-mass-ops-message--${messageLevel}`}
          role={messageLevel === 'error' ? 'alert' : 'status'}
        >
          {message}
        </p>
      ) : null}
    </section>
  )
}
