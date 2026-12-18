export type PollingMode = 'moving' | 'stationary';

export type LocationPermissionLevel = 'undetermined' | 'denied' | 'foreground_only' | 'always';

export type GpsSignalStatus = 'initializing' | 'locked' | 'unavailable' | 'permission_denied';

export interface LocationSample {
  latitude: number;
  longitude: number;
  altitude: number | null;
  accuracy: number | null;
  heading: number | null;
  speedMps: number | null;
  speedKmh: number;
  timestampMs: number;
}

export interface AdaptivePollingState {
  mode: PollingMode;
  pollIntervalMs: number;
  distanceIntervalM: number;
  candidateMode: PollingMode;
  candidateStreak: number;
  lastHeadingDeg: number | null;
  lastTransitionAtMs: number | null;
  lastReason: 'initial' | 'speed' | 'heading' | 'stationary' | 'hysteresis_hold';
}

export interface LocationPipelineSnapshot {
  permissionLevel: LocationPermissionLevel;
  gpsStatus: GpsSignalStatus;
  servicesEnabled: boolean;
  sample: LocationSample | null;
  polling: AdaptivePollingState;
  lastReceivedAtMs: number | null;
}
