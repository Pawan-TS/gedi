import { LOCATION_CONFIG } from '@/config/constants';
import { angularDeltaDegrees } from '@/services/geo/haversine';
import type { AdaptivePollingState, PollingMode } from '@/types/location';

export interface AdaptivePollingThresholds {
  movingSpeedThresholdKmh: number;
  headingChangeThresholdDeg: number;
  movingPollIntervalMs: number;
  stationaryPollIntervalMs: number;
  movingDistanceIntervalM: number;
  stationaryDistanceIntervalM: number;
  enterMovingStreak: number;
  enterStationaryStreak: number;
  maxAcceptedAccuracyM: number;
}

export interface AdaptivePollingInput {
  speedKmh: number | null;
  headingDeg: number | null;
  accuracyM: number | null;
  timestampMs: number;
}

export const DEFAULT_POLLING_THRESHOLDS: AdaptivePollingThresholds = {
  movingSpeedThresholdKmh: LOCATION_CONFIG.movingSpeedThresholdKmh,
  headingChangeThresholdDeg: LOCATION_CONFIG.headingChangeThresholdDeg,
  movingPollIntervalMs: LOCATION_CONFIG.movingPollIntervalMs,
  stationaryPollIntervalMs: LOCATION_CONFIG.stationaryPollIntervalMs,
  movingDistanceIntervalM: LOCATION_CONFIG.movingDistanceIntervalM,
  stationaryDistanceIntervalM: LOCATION_CONFIG.stationaryDistanceIntervalM,
  enterMovingStreak: LOCATION_CONFIG.enterMovingStreak,
  enterStationaryStreak: LOCATION_CONFIG.enterStationaryStreak,
  maxAcceptedAccuracyM: LOCATION_CONFIG.maxAcceptedAccuracyM,
};

export function createInitialAdaptivePollingState(
  initialMode: PollingMode = 'stationary',
  thresholds: AdaptivePollingThresholds = DEFAULT_POLLING_THRESHOLDS,
): AdaptivePollingState {
  const isMoving = initialMode === 'moving';
  return {
    mode: initialMode,
    pollIntervalMs: isMoving
      ? thresholds.movingPollIntervalMs
      : thresholds.stationaryPollIntervalMs,
    distanceIntervalM: isMoving
      ? thresholds.movingDistanceIntervalM
      : thresholds.stationaryDistanceIntervalM,
    candidateMode: initialMode,
    candidateStreak: 0,
    lastHeadingDeg: null,
    lastTransitionAtMs: null,
    lastReason: 'initial',
  };
}

export function mpsToKmh(speedMps: number | null | undefined): number {
  if (speedMps == null || !Number.isFinite(speedMps) || speedMps < 0) {
    return 0;
  }
  return speedMps * 3.6;
}

export function stepAdaptivePollingState(
  state: AdaptivePollingState,
  input: AdaptivePollingInput,
  thresholds: AdaptivePollingThresholds = DEFAULT_POLLING_THRESHOLDS,
): AdaptivePollingState {
  // Ignore wildly inaccurate coarse fixes so GPS jumps don't flap polling mode
  if (
    input.accuracyM != null &&
    Number.isFinite(input.accuracyM) &&
    input.accuracyM > thresholds.maxAcceptedAccuracyM
  ) {
    return {
      ...state,
      lastReason: 'hysteresis_hold',
    };
  }

  const speedKmh =
    input.speedKmh != null && Number.isFinite(input.speedKmh) && input.speedKmh >= 0
      ? input.speedKmh
      : 0;

  const validHeading =
    input.headingDeg != null && Number.isFinite(input.headingDeg) && input.headingDeg >= 0
      ? ((input.headingDeg % 360) + 360) % 360
      : null;

  const headingDelta =
    validHeading != null && state.lastHeadingDeg != null
      ? angularDeltaDegrees(validHeading, state.lastHeadingDeg)
      : 0;

  const isSpeedMoving = speedKmh > thresholds.movingSpeedThresholdKmh;
  const isHeadingTurning =
    validHeading != null &&
    state.lastHeadingDeg != null &&
    headingDelta >= thresholds.headingChangeThresholdDeg &&
    speedKmh > 3; // Ignore compass jitter while motorcycle is parked

  const sampleMode: PollingMode = isSpeedMoving || isHeadingTurning ? 'moving' : 'stationary';

  const nextHeading = validHeading ?? state.lastHeadingDeg;

  // Sample matches current active mode -> reset pending opposite streak
  if (sampleMode === state.mode) {
    return {
      ...state,
      candidateMode: state.mode,
      candidateStreak: 0,
      lastHeadingDeg: nextHeading,
      lastReason:
        state.mode === 'moving'
          ? isHeadingTurning && !isSpeedMoving
            ? 'heading'
            : 'speed'
          : 'stationary',
    };
  }

  // Sample disagrees with active mode -> advance hysteresis counter
  const nextStreak = state.candidateMode === sampleMode ? state.candidateStreak + 1 : 1;

  const requiredStreak =
    sampleMode === 'moving' ? thresholds.enterMovingStreak : thresholds.enterStationaryStreak;

  if (nextStreak < requiredStreak) {
    return {
      ...state,
      candidateMode: sampleMode,
      candidateStreak: nextStreak,
      lastHeadingDeg: nextHeading,
      lastReason: 'hysteresis_hold',
    };
  }

  const switchingToMoving = sampleMode === 'moving';
  return {
    mode: sampleMode,
    pollIntervalMs: switchingToMoving
      ? thresholds.movingPollIntervalMs
      : thresholds.stationaryPollIntervalMs,
    distanceIntervalM: switchingToMoving
      ? thresholds.movingDistanceIntervalM
      : thresholds.stationaryDistanceIntervalM,
    candidateMode: sampleMode,
    candidateStreak: 0,
    lastHeadingDeg: nextHeading,
    lastTransitionAtMs: input.timestampMs,
    lastReason: switchingToMoving
      ? isHeadingTurning && !isSpeedMoving
        ? 'heading'
        : 'speed'
      : 'stationary',
  };
}
