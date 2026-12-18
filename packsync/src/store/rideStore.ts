import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStateStorage } from '@/store/mmkv';
import type { SavedDestination } from '@/types/places';
import type { ActiveRide } from '@/types/ride';

interface RideState {
  sessionUserId: string | null;
  activeRide: ActiveRide | null;
  destination: SavedDestination | null;
  setSessionUserId: (userId: string) => void;
  setActiveRide: (ride: ActiveRide) => void;
  clearActiveRide: () => void;
  setDestination: (destination: SavedDestination) => void;
  clearDestination: () => void;
}

export const useRideStore = create<RideState>()(
  persist(
    (set) => ({
      sessionUserId: null,
      activeRide: null,
      destination: null,
      setSessionUserId: (sessionUserId) => set({ sessionUserId }),
      setActiveRide: (activeRide) =>
        set((state) => ({
          activeRide,
          // Sync destination from joined/created ride if present
          destination: activeRide.destination ?? state.destination,
        })),
      clearActiveRide: () => set({ activeRide: null }),
      setDestination: (destination) =>
        set({
          destination: {
            placeId: destination.placeId,
            name: destination.name,
            formattedAddress: destination.formattedAddress,
            latitude: destination.latitude,
            longitude: destination.longitude,
          },
        }),
      clearDestination: () => set({ destination: null }),
    }),
    {
      name: 'packsync-ride',
      storage: createJSONStorage(() => mmkvStateStorage),
    },
  ),
);
