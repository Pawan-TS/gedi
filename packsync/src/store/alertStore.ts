import { create } from 'zustand';

import {
  acknowledgeSpreadAlert,
  createInitialSpreadAlertState,
  evaluateSpreadAlert,
  type PackSpreadResult,
  type SpreadAlertState,
} from '@/services/spread/packSpread';
import type { RiderRole } from '@/types/events';

export interface HoldUpAlertBanner {
  id: string;
  senderUserId: string;
  senderName: string;
  senderRole: RiderRole;
  receivedAtMs: number;
  expiresAtMs: number;
}

interface AlertStoreState {
  rideId: string | null;
  holdUpAlert: HoldUpAlertBanner | null;
  spreadAlert: SpreadAlertState;
  ensureRideScope: (rideId: string) => void;
  triggerHoldUp: (alert: HoldUpAlertBanner) => void;
  acknowledgeHoldUp: () => void;
  expireHoldUpIfNeeded: (nowMs: number) => void;
  evaluateLeadSpread: (spread: PackSpreadResult, thresholdMeters: number, nowMs: number) => boolean;
  acknowledgeSpread: () => void;
  resetAlerts: () => void;
}

export const useAlertStore = create<AlertStoreState>((set, get) => ({
  rideId: null,
  holdUpAlert: null,
  spreadAlert: createInitialSpreadAlertState(),
  ensureRideScope: (rideId) =>
    set((state) => {
      if (state.rideId === rideId) {
        return state;
      }
      return {
        rideId,
        holdUpAlert: null,
        spreadAlert: createInitialSpreadAlertState(),
      };
    }),
  triggerHoldUp: (alert) => set({ holdUpAlert: alert }),
  acknowledgeHoldUp: () => set({ holdUpAlert: null }),
  expireHoldUpIfNeeded: (nowMs) => {
    const current = get().holdUpAlert;
    if (current && nowMs >= current.expiresAtMs) {
      set({ holdUpAlert: null });
    }
  },
  evaluateLeadSpread: (spread, thresholdMeters, nowMs) => {
    const prev = get().spreadAlert;
    const result = evaluateSpreadAlert(prev, spread, {
      thresholdMeters,
      nowMs,
    });
    if (result.state !== prev) {
      set({ spreadAlert: result.state });
    }
    return result.shouldAnnounceTts;
  },
  acknowledgeSpread: () =>
    set((state) => ({
      spreadAlert: acknowledgeSpreadAlert(state.spreadAlert),
    })),
  resetAlerts: () =>
    set({
      rideId: null,
      holdUpAlert: null,
      spreadAlert: createInitialSpreadAlertState(),
    }),
}));
