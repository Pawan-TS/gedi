import { Redirect } from 'expo-router';
import React from 'react';

import { ConsentGate } from '@/components/preRide/ConsentGate';
import { useRideStore } from '@/store/rideStore';
import { useSettingsStore } from '@/store/settingsStore';

export default function IndexScreen() {
  const hasAcceptedLocationConsent = useSettingsStore((state) => state.hasAcceptedLocationConsent);
  const acceptLocationConsent = useSettingsStore((state) => state.acceptLocationConsent);
  const activeRide = useRideStore((state) => state.activeRide);

  if (!hasAcceptedLocationConsent) {
    return <ConsentGate onAccept={acceptLocationConsent} />;
  }

  if (activeRide) {
    return <Redirect href="/ride" />;
  }

  return <Redirect href="/lobby" />;
}
