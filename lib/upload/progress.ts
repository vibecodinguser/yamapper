/** Шкала прогресса конвертации и загрузки: проценты видны в интерфейсе. */
export const UPLOAD_PROGRESS = {
  reset: 0,
  authStart: 3,
  conversionStart: 8,
  conversionEnd: 55,
  uploadStart: 60,
  uploadTickCeiling: 95,
  uploadTickIntervalMs: 350,
  complete: 100,
} as const
