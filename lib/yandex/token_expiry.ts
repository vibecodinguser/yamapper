/**
 * Срок жизни OAuth-токена и момент, когда его пора продлить.
 *
 * Яндекс отдаёт `expires_in` в ответе implicit-flow (в URL-фрагменте, в
 * секундах), поэтому дату истечения считаем сами. Точный TTL задаётся
 * правами, выбранными при регистрации приложения, и публично не объявлен —
 * нам он и не нужен: работаем с тем значением, которое пришло.
 */

const DAY_MS = 24 * 60 * 60 * 1000

/** Обычный порог: продлеваем за неделю до истечения. */
export const RENEW_BEFORE_MS = 7 * DAY_MS

/**
 * С какого срока жизни порог считается «коротким».
 *
 * Если токен живёт меньше двух недель, «за неделю» означало бы продление на
 * каждом открытии панели. В этом случае продлеваем на половине срока.
 */
export const SHORT_TTL_MS = 14 * DAY_MS

export type TokenExpiry = {
  /** Момент истечения, мс от эпохи. */
  expiresAt: number
  /** Полный срок жизни токена, мс — нужен, чтобы отличить короткий TTL. */
  ttlMs: number
}

/**
 * Дата истечения из `expires_in`.
 *
 * `null` — Яндекс не прислал срок (или прислал мусор): тогда остаётся только
 * реактивный путь по `401`, выдумывать TTL нельзя.
 */
export const computeTokenExpiry = ({
  expiresIn,
  now,
}: {
  expiresIn: number
  now: number
}): TokenExpiry | null => {
  if (!Number.isFinite(expiresIn) || expiresIn <= 0) return null
  const ttlMs = expiresIn * 1000
  return { expiresAt: now + ttlMs, ttlMs }
}

/** Пора ли молча продлить токен. Истёкший — тоже «пора». */
export const shouldRenewToken = ({
  expiry,
  now,
}: {
  expiry: TokenExpiry
  now: number
}): boolean => {
  const threshold = Math.min(RENEW_BEFORE_MS, Math.floor(expiry.ttlMs / 2))
  return expiry.expiresAt - now <= threshold
}
