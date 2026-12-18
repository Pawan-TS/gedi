import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';

import { locationService } from '@/services/location/locationService';
import type { LocationPipelineSnapshot } from '@/types/location';

export function useLocationPipeline(enabled: boolean) {
  const [snapshot, setSnapshot] = useState<LocationPipelineSnapshot>(() =>
    locationService.getSnapshot(),
  );

  useEffect(() => {
    const unsubscribe = locationService.subscribe(setSnapshot);
    if (enabled) {
      void locationService.start();
    } else {
      void locationService.stop();
    }

    return () => {
      unsubscribe();
      if (enabled) {
        void locationService.stop();
      }
    };
  }, [enabled]);

  const requestPermissions = useCallback(async () => {
    await locationService.requestPermissionsInContext();
    await locationService.ensureTrackingActive();
  }, []);

  const openSystemSettings = useCallback(async () => {
    await Linking.openSettings();
  }, []);

  return {
    snapshot,
    requestPermissions,
    openSystemSettings,
  };
}
