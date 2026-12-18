import { GHOST_CONFIG } from '@/config/constants';
import type { GhostProjectedPoint, PackRiderState } from '@/types/ride';

const EARTH_RADIUS_METERS = 6_371_000;

export interface GhostTransitionEvent {
  userId: string;
  displayName: string;
  kind: 'entered_ghost' | 'recovered';
  atMs: number;
}

export interface GhostEvaluationResult {
  riders: Record<string, PackRiderState>;
  transitions: GhostTransitionEvent[];
}

/**
 * Evaluates all co-riders against the RECEIVER's local clock (`nowMs`).
 * Never uses sender `sentAt` for staleness so drifted phone clocks cannot trigger false Ghosts.
 */
export function evaluateGhostStates(
  riders: Record<string, PackRiderState>,
  nowMs: number,
  staleThresholdMs: number = GHOST_CONFIG.staleThresholdMs,
): GhostEvaluationResult {
  const nextRiders: Record<string, PackRiderState> = {};
  const transitions: GhostTransitionEvent[] = [];
  let changed = false;

  for (const [userId, rider] of Object.entries(riders)) {
    const elapsedMs = Math.max(0, nowMs - rider.receivedAtMs);
    const shouldBeGhost = elapsedMs > staleThresholdMs;

    if (shouldBeGhost && !rider.isGhost) {
      changed = true;
      nextRiders[userId] = {
        ...rider,
        isGhost: true,
        ghostSinceMs: nowMs,
      };
      transitions.push({
        userId,
        displayName: rider.displayName,
        kind: 'entered_ghost',
        atMs: nowMs,
      });
    } else if (!shouldBeGhost && rider.isGhost) {
      changed = true;
      nextRiders[userId] = {
        ...rider,
        isGhost: false,
        ghostSinceMs: null,
      };
      transitions.push({
        userId,
        displayName: rider.displayName,
        kind: 'recovered',
        atMs: nowMs,
      });
    } else {
      nextRiders[userId] = rider;
    }
  }

  return {
    riders: changed ? nextRiders : riders,
    transitions,
  };
}

/**
 * Dead-reckons a Ghost rider's dashed trajectory endpoint along last known heading,
 * proportional to last known speed, capped at `maxProjectionSeconds` (60s) of travel.
 */
export function projectGhostEndpoint(
  rider: Pick<PackRiderState, 'lat' | 'lng' | 'heading' | 'speedKmh' | 'receivedAtMs'>,
  nowMs: number,
  options?: {
    maxProjectionSeconds?: number;
    minSpeedForVectorKmh?: number;
  },
): GhostProjectedPoint | null {
  const maxSeconds = options?.maxProjectionSeconds ?? GHOST_CONFIG.maxProjectionSeconds;
  const minSpeedKmh = options?.minSpeedForVectorKmh ?? GHOST_CONFIG.minSpeedForVectorKmh;

  if (rider.heading == null || !Number.isFinite(rider.heading)) {
    return null;
  }
  if (!Number.isFinite(rider.speedKmh) || rider.speedKmh < minSpeedKmh) {
    return null;
  }

  const elapsedSeconds = Math.max(0, (nowMs - rider.receivedAtMs) / 1000);
  const clampedSeconds = Math.min(elapsedSeconds, maxSeconds);
  if (clampedSeconds <= 0) {
    return null;
  }

  const speedMps = rider.speedKmh / 3.6;
  const distanceMeters = speedMps * clampedSeconds;
  if (distanceMeters <= 1) {
    return null;
  }

  const angularDistance = distanceMeters / EARTH_RADIUS_METERS;
  const bearingRad = (rider.heading * Math.PI) / 180;
  const lat1 = (rider.lat * Math.PI) / 180;
  const lng1 = (rider.lng * Math.PI) / 180;

  const sinLat1 = Math.sin(lat1);
  const cosLat1 = Math.cos(lat1);
  const sinAd = Math.sin(angularDistance);
  const cosAd = Math.cos(angularDistance);

  const lat2 = Math.asin(sinLat1 * cosAd + cosLat1 * sinAd * Math.cos(bearingRad));
  const lng2 =
    lng1 + Math.atan2(Math.sin(bearingRad) * sinAd * cosLat1, cosAd - sinLat1 * Math.sin(lat2));

  return {
    latitude: (lat2 * 180) / Math.PI,
    longitude: (((lng2 * 180) / Math.PI + 540) % 360) - 180,
  };
}
