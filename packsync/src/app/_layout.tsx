import '@/services/location/backgroundTask';

import { registerGlobals } from '@livekit/react-native';
import Mapbox from '@rnmapbox/maps';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { THEME } from '@/config/constants';
import { getEnv } from '@/config/env';

registerGlobals();

const { mapboxAccessToken } = getEnv();
if (mapboxAccessToken) {
  void Mapbox.setAccessToken(mapboxAccessToken);
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: THEME.background },
          animation: 'none',
        }}
      />
    </SafeAreaProvider>
  );
}
