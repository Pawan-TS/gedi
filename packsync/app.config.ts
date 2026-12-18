import type { ConfigContext, ExpoConfig } from 'expo/config';

const MAPBOX_DOWNLOADS_TOKEN =
  process.env.MAPBOX_DOWNLOADS_TOKEN ?? process.env.RNMAPBOX_MAPS_DOWNLOAD_TOKEN;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'PackSync',
  slug: 'packsync',
  scheme: 'packsync',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  backgroundColor: '#000000',
  ios: {
    supportsTablet: false,
    bundleIdentifier: 'com.packsync.app',
    infoPlist: {
      NSMicrophoneUsageDescription:
        'PackSync uses your microphone for low-bandwidth pack voice intercom while riding.',
      NSLocationWhenInUseUsageDescription:
        'PackSync uses your location while riding to show your speed and live position on the ride map.',
      NSLocationAlwaysAndWhenInUseUsageDescription:
        'PackSync needs background location access so your ride tracking stays active when your phone screen is off or mounted.',
      UIBackgroundModes: ['location', 'audio'],
    },
  },
  android: {
    package: 'com.packsync.app',
    adaptiveIcon: {
      backgroundColor: '#000000',
    },
    permissions: [
      'ACCESS_COARSE_LOCATION',
      'ACCESS_FINE_LOCATION',
      'ACCESS_BACKGROUND_LOCATION',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_LOCATION',
      'FOREGROUND_SERVICE_MICROPHONE',
      'RECORD_AUDIO',
      'MODIFY_AUDIO_SETTINGS',
      'BLUETOOTH',
      'BLUETOOTH_CONNECT',
      'POST_NOTIFICATIONS',
      'ACCESS_NETWORK_STATE',
    ],
  },
  plugins: [
    'expo-router',
    'expo-dev-client',
    [
      '@rnmapbox/maps',
      {
        RNMapboxMapsUseV11: true,
        ...(MAPBOX_DOWNLOADS_TOKEN ? { RNMapboxMapsDownloadToken: MAPBOX_DOWNLOADS_TOKEN } : {}),
      },
    ],
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'PackSync uses your location to display speed and position on the ride map.',
        locationAlwaysAndWhenInUsePermission:
          'PackSync tracks your ride in the background when your screen turns off in the handlebar mount.',
        isIosBackgroundLocationEnabled: true,
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    [
      '@livekit/react-native-expo-plugin',
      {
        android: {
          audioType: 'communication',
        },
        ios: {
          enableMultitaskingCameraAccess: false,
        },
      },
    ],
    [
      '@config-plugins/react-native-webrtc',
      {
        microphonePermission:
          'PackSync uses your microphone for low-bandwidth pack voice intercom while riding.',
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
});
