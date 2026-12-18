import { SPREAD_CONFIG } from '@/config/constants';
import { formatDistanceCompact, haversineDistanceMeters } from '@/services/geo/haversine';
import type { RiderRole } from '@/types/events';
import type { LocationSample } from '@/types/location';
import type { PackRiderState } from '@/types/ride';

export type PackSpreadStatus = 'no_lead' | 'no_sweep' | 'live' | 'last_known';

export interface PackSpreadResult {
  status: PackSpreadStatus;
  distanceMeters: number | null;
  formattedDistance: string;
  isLastKnown: boolean;
  leadIsGhost: boolean;
  sweepIsGhost: boolean;
  leadName: string | null;
  sweepName: string | null;
  computedAtMs: number;
}

export interface ComputePackSpreadInput {
  selfUserId: string;
  selfRole: RiderRole;
  selfDisplayName?: string;
  selfSample: LocationSample | null;
  selfGpsLocked: boolean;
  riders: PackRiderState[];
  nowMs?: number;
}

interface SpreadEndpoint {
  latitude: number;
  longitude: number;
  isGhost: boolean;
  displayName: string;
}

function resolveEndpoint(
  targetRole: 'lead' | 'sweep',
  input: ComputePackSpreadInput,
): SpreadEndpoint | null {
  if (input.selfRole === targetRole) {
    if (!input.selfSample) {
      return null;
    }
    return {
      latitude: input.selfSample.latitude,
      longitude: input.selfSample.longitude,
      isGhost: !input.selfGpsLocked,
      displayName:
        input.selfDisplayName && input.selfDisplayName.trim().length > 0
          ? input.selfDisplayName.trim()
          : targetRole === 'lead'
            ? 'Lead'
            : 'Sweep',
    };
  }

  const remote = input.riders.find(
    (rider) => rider.role === targetRole && rider.userId !== input.selfUserId,
  );
  if (!remote) {
    return null;
  }

  return {
    latitude: remote.lat,
    longitude: remote.lng,
    isGhost: remote.isGhost,
    displayName: remote.displayName,
  };
}

/**
 * Computes straight-line Lead-to-Sweep pack spread using Haversine distance.
 * Note: This is straight-line distance, not road/route distance.
 * If either Lead or Sweep is in Ghost Mode (or self GPS is stale), marks `isLastKnown: true`.
 */
export function computePackSpread(input: ComputePackSpreadInput): PackSpreadResult {
  const computedAtMs = input.nowMs ?? Date.now();
  const lead = resolveEndpoint('lead', input);
  const sweep = resolveEndpoint('sweep', input);

  if (!lead) {
    return {
      status: 'no_lead',
      distanceMeters: null,
      formattedDistance: '--',
      isLastKnown: false,
      leadIsGhost: false,
      sweepIsGhost: sweep?.isGhost ?? false,
      leadName: null,
      sweepName: sweep?.displayName ?? null,
      computedAtMs,
    };
  }

  if (!sweep) {
    return {
      status: 'no_sweep',
      distanceMeters: null,
      formattedDistance: '--',
      isLastKnown: false,
      leadIsGhost: lead.isGhost,
      sweepIsGhost: false,
      leadName: lead.displayName,
      sweepName: null,
      computedAtMs,
    };
  }

  const distanceMeters = haversineDistanceMeters(
    { latitude: lead.latitude, longitude: lead.longitude },
    { latitude: sweep.latitude, longitude: sweep.longitude },
  );
  const isLastKnown = lead.isGhost || sweep.isGhost;

  return {
    status: isLastKnown ? 'last_known' : 'live',
    distanceMeters,
    formattedDistance: formatDistanceCompact(distanceMeters),
    isLastKnown,
    leadIsGhost: lead.isGhost,
    sweepIsGhost: sweep.isGhost,
    leadName: lead.displayName,
    sweepName: sweep.displayName,
    computedAtMs,
  };
}

export interface SpreadAlertState {
  isExceeded: boolean;
  exceedStreak: number;
  lastTriggeredAtMs: number | null;
  acknowledgedForCurrentBreach: boolean;
  activeBannerVisible: boolean;
}

export interface EvaluateSpreadAlertOptions {
  thresholdMeters: number;
  nowMs: number;
  hysteresisRatio?: number;
  enterStreak?: number;
  alertCooldownMs?: number;
}

export interface EvaluateSpreadAlertResult {
  state: SpreadAlertState;
  shouldAnnounceTts: boolean;
}

export function createInitialSpreadAlertState(): SpreadAlertState {
  return {
    isExceeded: false,
    exceedStreak: 0,
    lastTriggeredAtMs: null,
    acknowledgedForCurrentBreach: false,
    activeBannerVisible: false,
  };
}

export function acknowledgeSpreadAlert(prevState: SpreadAlertState): SpreadAlertState {
  if (!prevState.isExceeded && !prevState.activeBannerVisible) {
    return prevState;
  }
  return {
    ...prevState,
    acknowledgedForCurrentBreach: true,
    activeBannerVisible: false,
  };
}

/**
 * Evaluates whether Lead-to-Sweep pack spread has breached the configured threshold.
 * Enforces hysteresis, consecutive-sample confirmation, Ghost safety (never triggers live
 * alerts on Ghost/last-known positions), cooldowns, and ACK suppression.
 */
export function evaluateSpreadAlert(
  prevState: SpreadAlertState,
  spread: PackSpreadResult,
  options: EvaluateSpreadAlertOptions,
): EvaluateSpreadAlertResult {
  const hysteresisRatio = options.hysteresisRatio ?? SPREAD_CONFIG.hysteresisRatio;
  const enterStreak = options.enterStreak ?? SPREAD_CONFIG.enterStreak;
  const alertCooldownMs = options.alertCooldownMs ?? SPREAD_CONFIG.alertCooldownMs;
  const clearThresholdMeters = options.thresholdMeters * hysteresisRatio;

  if (spread.status === 'no_lead' || spread.status === 'no_sweep') {
    if (
      !prevState.isExceeded &&
      prevState.exceedStreak === 0 &&
      !prevState.acknowledgedForCurrentBreach &&
      !prevState.activeBannerVisible
    ) {
      return { state: prevState, shouldAnnounceTts: false };
    }
    return {
      state: {
        ...prevState,
        isExceeded: false,
        exceedStreak: 0,
        acknowledgedForCurrentBreach: false,
        activeBannerVisible: false,
      },
      shouldAnnounceTts: false,
    };
  }

  // Ghost safety: never trigger live spread alerts when either endpoint is stale/Ghost.
  if (spread.status === 'last_known' || spread.distanceMeters === null) {
    if (prevState.exceedStreak === 0) {
      return { state: prevState, shouldAnnounceTts: false };
    }
    return {
      state: {
        ...prevState,
        exceedStreak: 0,
      },
      shouldAnnounceTts: false,
    };
  }

  const distance = spread.distanceMeters;

  if (!prevState.isExceeded) {
    if (distance >= options.thresholdMeters) {
      const nextStreak = prevState.exceedStreak + 1;
      if (nextStreak >= enterStreak) {
        const cooldownElapsed =
          prevState.lastTriggeredAtMs === null ||
          options.nowMs - prevState.lastTriggeredAtMs >= alertCooldownMs;
        return {
          state: {
            isExceeded: true,
            exceedStreak: nextStreak,
            lastTriggeredAtMs: cooldownElapsed ? options.nowMs : prevState.lastTriggeredAtMs,
            acknowledgedForCurrentBreach: false,
            activeBannerVisible: true,
          },
          shouldAnnounceTts: cooldownElapsed,
        };
      }
      return {
        state: {
          ...prevState,
          exceedStreak: nextStreak,
        },
        shouldAnnounceTts: false,
      };
    }

    if (prevState.exceedStreak === 0) {
      return { state: prevState, shouldAnnounceTts: false };
    }
    return {
      state: {
        ...prevState,
        exceedStreak: 0,
      },
      shouldAnnounceTts: false,
    };
  }

  // Already in exceeded state: wait until spread drops below hysteresis clear threshold
  if (distance <= clearThresholdMeters) {
    return {
      state: {
        ...prevState,
        isExceeded: false,
        exceedStreak: 0,
        acknowledgedForCurrentBreach: false,
        activeBannerVisible: false,
      },
      shouldAnnounceTts: false,
    };
  }

  // Still exceeded and not ACKed: re-announce once cooldown elapses
  if (
    !prevState.acknowledgedForCurrentBreach &&
    prevState.lastTriggeredAtMs !== null &&
    options.nowMs - prevState.lastTriggeredAtMs >= alertCooldownMs
  ) {
    return {
      state: {
        ...prevState,
        lastTriggeredAtMs: options.nowMs,
        activeBannerVisible: true,
      },
      shouldAnnounceTts: true,
    };
  }

  return { state: prevState, shouldAnnounceTts: false };
}

export function formatSpreadSpeechThreshold(thresholdMeters: number): string {
  if (thresholdMeters < 1000) {
    return `${Math.round(thresholdMeters)} meters`;
  }
  const km = thresholdMeters / 1000;
  return Number.isInteger(km)
    ? `${km} kilometer${km === 1 ? '' : 's'}`
    : `${km.toFixed(1)} kilometers`;
}
