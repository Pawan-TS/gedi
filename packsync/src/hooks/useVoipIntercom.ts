import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useState } from 'react';

import { type VoipStateSnapshot } from '@/services/voip/voipController';
import { voipService } from '@/services/voip/voipService';
import { useSettingsStore, type VoipMicMode } from '@/store/settingsStore';
import type { ActiveRide } from '@/types/ride';

export function useVoipIntercom(activeRide: ActiveRide | null, sessionUserId: string | null) {
  const [voipState, setVoipState] = useState<VoipStateSnapshot>(() => voipService.getSnapshot());
  const storedMicMode = useSettingsStore((state) => state.voipMicMode);
  const setStoredMicMode = useSettingsStore((state) => state.setVoipMicMode);

  useEffect(() => {
    const unsub = voipService.subscribe(setVoipState);
    return unsub;
  }, []);

  useEffect(() => {
    if (!activeRide || !sessionUserId) {
      void voipService.disconnect();
      return;
    }

    const initialMode = useSettingsStore.getState().voipMicMode;
    void voipService.connect(activeRide.id, initialMode);

    return () => {
      void voipService.disconnect();
    };
  }, [activeRide, sessionUserId]);

  const toggleMute = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    void voipService.toggleMute();
  }, []);

  const setMicMode = useCallback(
    (nextMode: VoipMicMode) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setStoredMicMode(nextMode);
      void voipService.setMicMode(nextMode);
    },
    [setStoredMicMode],
  );

  const toggleMicMode = useCallback(() => {
    const nextMode: VoipMicMode = storedMicMode === 'open_mic' ? 'ptt' : 'open_mic';
    setMicMode(nextMode);
  }, [storedMicMode, setMicMode]);

  const handlePttPressIn = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    void voipService.setPttPressed(true);
  }, []);

  const handlePttPressOut = useCallback(() => {
    void voipService.setPttPressed(false);
  }, []);

  return {
    voipState,
    micMode: storedMicMode,
    toggleMute,
    toggleMicMode,
    handlePttPressIn,
    handlePttPressOut,
  };
}
