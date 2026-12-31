import type { MapLocation } from '@/lib/go_to/links'
import {
  buildNmapsUrlFromLocation,
  locationsEqual,
  normalizeMapLocation,
} from '@/lib/go_to_map_sync'
import {
  isStaleNakarteZoomEcho,
  NAKARTE_ZOOM_PUSH_GRACE_MS,
  resolveIncomingLocation,
  resolveOutgoingLocation,
  SPLIT_MAX_RECOMMENDED_ZOOM,
  SPLIT_OPENING_GRACE_MS,
  type SplitSyncMode,
  SYNC_DEBOUNCE_MS,
} from '@/lib/go_to_split_view/core'
import { postLocationToIframe } from './split_bridge'

export class SplitLocationCoordinator {
  private syncTimer: ReturnType<typeof setTimeout> | undefined
  private pendingNakarteZoomPushTimer: ReturnType<typeof setTimeout> | undefined
  private lastPushedZoom: number | null = null
  private pendingNakarteZoomPush: MapLocation | null = null
  private nmapsLocation: MapLocation | null = null
  private nakarteLocation: MapLocation | null = null
  private syncMode: SplitSyncMode = 'full'
  private readonly initialLocation: MapLocation
  private openingGraceEndTime: number

  constructor(
    private readonly iframe: HTMLIFrameElement,
    initialLocation: MapLocation,
    openingGraceMs: number = SPLIT_OPENING_GRACE_MS,
  ) {
    this.initialLocation = normalizeMapLocation(initialLocation)
    this.nmapsLocation = this.initialLocation
    this.nakarteLocation = this.initialLocation
    this.lastPushedZoom = this.initialLocation.zoom
    this.openingGraceEndTime = Date.now() + openingGraceMs
  }

  public isOpeningGracePeriod(): boolean {
    return Date.now() < this.openingGraceEndTime
  }

  public getSyncMode(): SplitSyncMode {
    return this.syncMode
  }

  public setSyncMode(mode: SplitSyncMode): void {
    if (this.syncMode === mode) return
    this.syncMode = mode
    clearTimeout(this.syncTimer)
    this.syncTimer = undefined
    this.clearPendingNakarteZoomPush()
    this.lastPushedZoom = null
  }

  public getNmapsLocation(): MapLocation | null {
    return this.nmapsLocation
  }

  public getNakarteLocation(): MapLocation | null {
    return this.nakarteLocation
  }

  public postInitialLocation(): void {
    const loc = this.initialLocation ?? this.nmapsLocation
    if (loc) {
      postLocationToIframe(this.iframe, loc)
      this.nakarteLocation = loc
      this.nmapsLocation = loc
    }
  }

  public pushLocationToNakarte(location: MapLocation, immediate = false): void {
    if (this.isOpeningGracePeriod() && !locationsEqual(location, this.initialLocation)) {
      return
    }

    const normalized = normalizeMapLocation(location)
    this.nmapsLocation = normalized

    const outgoing = resolveOutgoingLocation(normalized, this.nakarteLocation, this.syncMode)
    if (!outgoing) return
    if (locationsEqual(outgoing, this.nakarteLocation)) return

    const isPanOnlyChange =
      this.nakarteLocation !== null &&
      outgoing.zoom === this.nakarteLocation.zoom &&
      !locationsEqual(outgoing, this.nakarteLocation)
    const shouldSendImmediately = immediate || isPanOnlyChange

    const send = (): void => {
      const zoomChanged =
        this.syncMode === 'full' &&
        this.lastPushedZoom !== null &&
        this.lastPushedZoom !== outgoing.zoom
      this.lastPushedZoom = this.syncMode === 'full' ? outgoing.zoom : null

      if (zoomChanged) {
        this.markPendingNakarteZoomPush(outgoing)
      }

      postLocationToIframe(this.iframe, outgoing)
      this.nakarteLocation = outgoing
    }

    clearTimeout(this.syncTimer)
    if (shouldSendImmediately) {
      send()
      return
    }

    this.syncTimer = setTimeout(send, SYNC_DEBOUNCE_MS)
  }

  public handleNakarteIncomingLocation(location: MapLocation): void {
    if (this.isOpeningGracePeriod() && !locationsEqual(location, this.initialLocation)) {
      return
    }

    const normalized = normalizeMapLocation(location)

    if (this.syncMode === 'independent') {
      this.nakarteLocation = normalized
      return
    }

    if (this.syncMode === 'center') {
      this.nakarteLocation = normalized
      const resolved = resolveIncomingLocation(normalized, this.nmapsLocation, this.syncMode)
      if (!resolved || !this.nmapsLocation) return
      if (locationsEqual(resolved, this.nmapsLocation)) return
      this.scheduleSyncFromNakarte(resolved, normalized)
      return
    }

    if (
      this.pendingNakarteZoomPush &&
      isStaleNakarteZoomEcho(normalized, this.pendingNakarteZoomPush)
    ) {
      return
    }

    if (this.pendingNakarteZoomPush && normalized.zoom === this.pendingNakarteZoomPush.zoom) {
      this.clearPendingNakarteZoomPush()
    }

    const targetZoom =
      this.nmapsLocation &&
      this.nmapsLocation.zoom > SPLIT_MAX_RECOMMENDED_ZOOM &&
      normalized.zoom <= SPLIT_MAX_RECOMMENDED_ZOOM
        ? this.nmapsLocation.zoom
        : normalized.zoom

    const resolvedLocation: MapLocation = {
      ...normalized,
      zoom: targetZoom,
    }

    if (!locationsEqual(resolvedLocation, this.nakarteLocation)) {
      this.scheduleSyncFromNakarte(resolvedLocation)
    }
  }

  public resolveLocationForNakarteSync(urlLocation: MapLocation): MapLocation {
    return normalizeMapLocation(urlLocation)
  }

  public dispose(): void {
    clearTimeout(this.syncTimer)
    this.syncTimer = undefined
    this.lastPushedZoom = null
    this.clearPendingNakarteZoomPush()

    this.nmapsLocation = null
    this.nakarteLocation = null
  }

  private markPendingNakarteZoomPush(location: MapLocation): void {
    this.pendingNakarteZoomPush = normalizeMapLocation(location)
    clearTimeout(this.pendingNakarteZoomPushTimer)
    this.pendingNakarteZoomPushTimer = setTimeout(() => {
      this.pendingNakarteZoomPush = null
      this.pendingNakarteZoomPushTimer = undefined
    }, NAKARTE_ZOOM_PUSH_GRACE_MS)
  }

  private clearPendingNakarteZoomPush(): void {
    this.pendingNakarteZoomPush = null
    clearTimeout(this.pendingNakarteZoomPushTimer)
    this.pendingNakarteZoomPushTimer = undefined
  }

  private scheduleSyncFromNakarte(
    location: MapLocation,
    nextNakarteLocation: MapLocation = location,
  ): void {
    const normalized = normalizeMapLocation(location)
    if (locationsEqual(normalized, this.nmapsLocation)) return

    this.nakarteLocation = normalizeMapLocation(nextNakarteLocation)
    clearTimeout(this.syncTimer)

    const applyToNmaps = (): void => {
      this.updateNmapsUrl(normalized)
      this.nmapsLocation = normalized
    }

    const isPanOnlyChange =
      this.nmapsLocation !== null && normalized.zoom === this.nmapsLocation.zoom

    if (isPanOnlyChange) {
      applyToNmaps()
      return
    }

    this.syncTimer = setTimeout(applyToNmaps, SYNC_DEBOUNCE_MS)
  }

  private updateNmapsUrl(location: MapLocation): void {
    const nextHref = buildNmapsUrlFromLocation(location, window.location.href)
    if (nextHref === window.location.href) return
    history.replaceState(history.state, '', nextHref)
    this.nmapsLocation = location
  }
}
