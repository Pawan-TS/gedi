import type * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState } from 'react-native';

import { LOCATION_CONFIG } from '@/config/constants';
import {
  createInitialAdaptivePollingState,
  mpsToKmh,
  stepAdaptivePollingState,
} from '@/services/location/adaptivePolling';
import { realtimeService } from '@/services/realtime/realtimeService';
import { useRideStore } from '@/store/rideStore';
import type { LocationSample } from '@/types/location';

export type BackgroundLocationSink = (sample: LocationSample, receivedAtMs: number) => void;

interface LocationTaskData {
  locations: Location.LocationObject[];
}

let activeSink: BackgroundLocationSink | null = null;
let lastBufferedSample: LocationSample | null = null;
let headlessPollingState = createInitialAdaptivePollingState('stationary');

export function registerBackgroundLocationSink(sink: BackgroundLocationSink | null): void {
  activeSink = sink;
  if (sink && lastBufferedSample) {
    sink(lastBufferedSample, Date.now());
  }
}

export function normalizeLocationObject(raw: Location.LocationObject): LocationSample {
  const speedMps = raw.coords.speed != null && raw.coords.speed >= 0 ? raw.coords.speed : null;
  const heading = raw.coords.heading != null && raw.coords.heading >= 0 ? raw.coords.heading : null;

  return {
    latitude: raw.coords.latitude,
    longitude: raw.coords.longitude,
    altitude: raw.coords.altitude ?? null,
    accuracy: raw.coords.accuracy ?? null,
    heading,
    speedMps,
    speedKmh: mpsToKmh(speedMps),
    timestampMs: raw.timestamp,
  };
}

// Top-level registration required by expo-task-manager so background wakes dispatch reliably.
if (!TaskManager.isTaskDefined(LOCATION_CONFIG.taskName)) {
  TaskManager.defineTask<LocationTaskData>(LOCATION_CONFIG.taskName, async ({ data, error }) => {
    if (error || !data?.locations?.length) {
      return;
    }

    // Coalesce batch to latest fix only; never replay stale fixes.
    const latestRaw = data.locations[data.locations.length - 1];
    if (!latestRaw) {
      return;
    }

    const receivedAtMs = Date.now();
    const sample = normalizeLocationObject(latestRaw);
    lastBufferedSample = sample;

    if (activeSink) {
      activeSink(sample, receivedAtMs);
    }

    // When backgrounded/screen-off, broadcast latest-only position via REST if WS is suspended
    if (AppState.currentState !== 'active' || !activeSink) {
      const { activeRide, sessionUserId } = useRideStore.getState();
      if (activeRide && activeRide.status === 'active' && sessionUserId) {
        headlessPollingState = stepAdaptivePollingState(headlessPollingState, {
          speedKmh: sample.speedKmh,
          headingDeg: sample.heading,
          accuracyM: sample.accuracy,
          timestampMs: receivedAtMs,
        });

        await realtimeService
          .publishPositionFromBackground(
            activeRide.id,
            {
              v: 1,
              userId: sessionUserId,
              role: activeRide.role,
              lat: sample.latitude,
              lng: sample.longitude,
              heading: sample.heading,
              speedKmh: sample.speedKmh,
              accuracy: sample.accuracy,
              sentAt: sample.timestampMs,
            },
            headlessPollingState.pollIntervalMs,
          )
          .catch(() => {
            // Silent background dropout: never crash or replay stale coordinates
          });
      }
    }
  });
}
