export const THEME = {
  background: '#000000',
  surface: '#0C0C0E',
  surfaceElevated: '#16161A',
  border: '#26262C',
  textPrimary: '#FFFFFF',
  textSecondary: '#A1A1AA',
  ok: '#00FF88',
  alert: '#FF3B30',
  warning: '#FFD60A',
  ghost: '#8E8E93',
} as const;

export const LOCATION_CONFIG = {
  taskName: 'PACKSYNC_BACKGROUND_LOCATION_TASK',
  movingSpeedThresholdKmh: 15,
  headingChangeThresholdDeg: 20,
  movingPollIntervalMs: 3_000,
  stationaryPollIntervalMs: 15_000,
  movingDistanceIntervalM: 10,
  stationaryDistanceIntervalM: 25,
  enterMovingStreak: 2,
  enterStationaryStreak: 3,
  maxAcceptedAccuracyM: 100,
  staleFixAfterMs: 15_000,
} as const;

export const MAP_CONFIG = {
  darkStyleUrl: 'mapbox://styles/mapbox/dark-v11',
  defaultIndiaCenter: [77.5946, 12.9716] as [number, number], // Bengaluru fallback before first GPS fix
  defaultZoom: 15,
  ridingPitch: 45,
} as const;

export const PLACES_CONFIG = {
  regionCode: 'IN',
  debounceMs: 350,
  minQueryLength: 2,
  biasRadiusMeters: 50_000,
  autocompleteFieldMask:
    'suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat',
  detailsFieldMask: 'id,displayName,formattedAddress,location',
} as const;

export const GHOST_CONFIG = {
  staleThresholdMs: 15_000,
  maxProjectionSeconds: 60,
  watchdogTickMs: 1_000,
  minSpeedForVectorKmh: 3,
} as const;

export const TTS_CONFIG = {
  ghostAlertDebounceMs: 25_000,
  holdUpDebounceMs: 8_000,
  spreadDebounceMs: 45_000,
  language: 'en-IN',
  rate: 1.0,
  pitch: 1.0,
} as const;

export const SPREAD_CONFIG = {
  defaultThresholdMeters: 1_000,
  thresholdOptionsMeters: [500, 1_000, 2_000] as const,
  hysteresisRatio: 0.85,
  enterStreak: 2,
  alertCooldownMs: 45_000,
  holdUpHoldDurationMs: 500,
  holdUpSendCooldownMs: 10_000,
  holdUpOverlayAutoClearMs: 30_000,
} as const;

export const VOIP_CONFIG = {
  opusMaxBitrateBps: 12_000,
  dtx: true,
  red: true,
  normalRemoteVolume: 1.0,
  duckedRemoteVolume: 0.2,
  reconnectMaxAttempts: 12,
  reconnectBaseDelayMs: 1_000,
  reconnectMaxDelayMs: 20_000,
} as const;

export const VOIP_CONFIG = {
  opusMaxBitrateBps: 12_000,
  dtx: true,
  red: true,
  normalRemoteVolume: 1.0,
  duckedRemoteVolume: 0.2,
  reconnectMaxAttempts: 12,
  reconnectBaseDelayMs: 1_000,
  reconnectMaxDelayMs: 20_000,
} as const;
