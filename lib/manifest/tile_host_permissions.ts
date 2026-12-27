/**
 * Необязательный доступ к хостам тайловых подложек.
 *
 * Пользователь сам вводит шаблон XYZ или базовый URL WMS, поэтому конкретный
 * хост заранее неизвестен. Объявляем общий HTTPS-паттерн необязательным и
 * запрашиваем уже выбранный хост при добавлении подложки.
 */

const TILE_HOST_PATTERN = 'https://*/*'

export type ManifestWithTileHosts = {
  manifest_version?: number
  optional_host_permissions?: string[]
  optional_permissions?: string[]
  [key: string]: unknown
}

export const moveTileHostPermissionsToOptional = (manifest: ManifestWithTileHosts): void => {
  const manifestVersion = manifest.manifest_version ?? 3

  if (manifestVersion === 2) {
    manifest.optional_permissions = Array.from(
      new Set([...(manifest.optional_permissions ?? []), TILE_HOST_PATTERN]),
    )
    return
  }

  manifest.optional_host_permissions = Array.from(
    new Set([...(manifest.optional_host_permissions ?? []), TILE_HOST_PATTERN]),
  )
}
