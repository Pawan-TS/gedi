import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/store/mmkv';
import type { PositionPayload, RiderRole } from '@/types/events';
import type { PackRiderState, RideMemberProfile } from '@/types/ride';

interface PackState {
  rideId: string | null;
  membersById: Record<string, RideMemberProfile>;
  riders: Record<string, PackRiderState>;
  ensureRideScope: (rideId: string) => void;
  setMembers: (members: Record<string, RideMemberProfile>) => void;
  upsertPosition: (payload: PositionPayload, receivedAtMs: number) => void;
  setRidersMap: (riders: Record<string, PackRiderState>) => void;
  removeRider: (userId: string) => void;
  clearPack: () => void;
}

function defaultNameForRole(role: RiderRole): string {
  if (role === 'lead') return 'Lead';
  if (role === 'sweep') return 'Sweep';
  return 'Rider';
}

export const usePackStore = create<PackState>()(
  persist(
    (set) => ({
      rideId: null,
      membersById: {},
      riders: {},
      ensureRideScope: (rideId) =>
        set((state) => {
          if (state.rideId === rideId) {
            return state;
          }
          return {
            rideId,
            membersById: {},
            riders: {},
          };
        }),
      setMembers: (membersById) =>
        set((state) => {
          const nextRiders = { ...state.riders };
          for (const [uid, rider] of Object.entries(nextRiders)) {
            const member = membersById[uid];
            if (member && rider.displayName !== member.displayName) {
              nextRiders[uid] = { ...rider, displayName: member.displayName };
            }
          }
          return { membersById, riders: nextRiders };
        }),
      upsertPosition: (payload, receivedAtMs) =>
        set((state) => {
          const existing = state.riders[payload.userId];
          // Reject out-of-order stale packets based on sender sentAt
          if (existing && payload.sentAt < existing.sentAt) {
            return state;
          }

          const member = state.membersById[payload.userId];
          const displayName =
            member?.displayName ?? existing?.displayName ?? defaultNameForRole(payload.role);

          return {
            riders: {
              ...state.riders,
              [payload.userId]: {
                userId: payload.userId,
                displayName,
                role: payload.role,
                lat: payload.lat,
                lng: payload.lng,
                heading: payload.heading,
                speedKmh: payload.speedKmh,
                accuracy: payload.accuracy,
                sentAt: payload.sentAt,
                receivedAtMs,
                isGhost: false,
                ghostSinceMs: null,
              },
            },
          };
        }),
      setRidersMap: (riders) => set({ riders }),
      removeRider: (userId) =>
        set((state) => {
          if (!state.riders[userId]) {
            return state;
          }
          const nextRiders = { ...state.riders };
          delete nextRiders[userId];
          return { riders: nextRiders };
        }),
      clearPack: () => set({ rideId: null, membersById: {}, riders: {} }),
    }),
    {
      name: 'packsync-pack-positions',
      storage: createJSONStorage(() => mmkvStateStorage),
    },
  ),
);
