import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { SPREAD_CONFIG } from '@/config/constants';
import { mmkvStateStorage } from '@/store/mmkv';

export type VoipMicMode = 'open_mic' | 'ptt';

interface SettingsState {
  displayName: string;
  hasAcceptedLocationConsent: boolean;
  consentAcceptedAtMs: number | null;
  spreadAlertThresholdMeters: number;
  voipMicMode: VoipMicMode;
  setDisplayName: (name: string) => void;
  setSpreadAlertThresholdMeters: (meters: number) => void;
  setVoipMicMode: (mode: VoipMicMode) => void;
  acceptLocationConsent: () => void;
  revokeLocationConsent: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      displayName: '',
      hasAcceptedLocationConsent: false,
      consentAcceptedAtMs: null,
      spreadAlertThresholdMeters: SPREAD_CONFIG.defaultThresholdMeters,
      voipMicMode: 'open_mic',
      setDisplayName: (name) => set({ displayName: name.trim() }),
      setSpreadAlertThresholdMeters: (meters) =>
        set({
          spreadAlertThresholdMeters:
            Number.isFinite(meters) && meters >= 200
              ? Math.round(meters)
              : SPREAD_CONFIG.defaultThresholdMeters,
        }),
      setVoipMicMode: (voipMicMode) => set({ voipMicMode }),
      acceptLocationConsent: () =>
        set({
          hasAcceptedLocationConsent: true,
          consentAcceptedAtMs: Date.now(),
        }),
      revokeLocationConsent: () =>
        set({
          hasAcceptedLocationConsent: false,
          consentAcceptedAtMs: null,
        }),
    }),
    {
      name: 'packsync-settings',
      storage: createJSONStorage(() => mmkvStateStorage),
    },
  ),
);
