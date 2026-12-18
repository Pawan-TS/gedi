import * as Location from 'expo-location';
import { AppState, PermissionsAndroid, Platform, type AppStateStatus } from 'react-native';

import { LOCATION_CONFIG, THEME } from '@/config/constants';
import {
  createInitialAdaptivePollingState,
  stepAdaptivePollingState,
} from '@/services/location/adaptivePolling';
import {
  normalizeLocationObject,
  registerBackgroundLocationSink,
} from '@/services/location/backgroundTask';
import type {
  AdaptivePollingState,
  LocationPermissionLevel,
  LocationPipelineSnapshot,
  LocationSample,
  PollingMode,
} from '@/types/location';

type SnapshotListener = (snapshot: LocationPipelineSnapshot) => void;

class LocationService {
  private listeners = new Set<SnapshotListener>();
  private foregroundSub: Location.LocationSubscription | null = null;
  private appStateSub: { remove: () => void } | null = null;
  private activeTrackingMode: 'none' | 'background_task' | 'foreground_watch' = 'none';
  private activePollingConfigMode: PollingMode | null = null;
  private isRunning = false;
  private isReconfiguring = false;

  private snapshot: LocationPipelineSnapshot = {
    permissionLevel: 'undetermined',
    gpsStatus: 'initializing',
    servicesEnabled: true,
    sample: null,
    polling: createInitialAdaptivePollingState('stationary'),
    lastReceivedAtMs: null,
  };

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): LocationPipelineSnapshot {
    return this.snapshot;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  async refreshPermissionsAndServices(): Promise<LocationPermissionLevel> {
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    const fg = await Location.getForegroundPermissionsAsync();

    let permissionLevel: LocationPermissionLevel = 'undetermined';
    if (fg.status === Location.PermissionStatus.GRANTED) {
      const bg = await Location.getBackgroundPermissionsAsync();
      permissionLevel =
        bg.status === Location.PermissionStatus.GRANTED ? 'always' : 'foreground_only';
    } else if (fg.status === Location.PermissionStatus.DENIED) {
      permissionLevel = 'denied';
    }

    this.snapshot = {
      ...this.snapshot,
      servicesEnabled,
      permissionLevel,
      gpsStatus: !servicesEnabled
        ? 'unavailable'
        : permissionLevel === 'denied' || permissionLevel === 'undetermined'
          ? 'permission_denied'
          : this.snapshot.sample
            ? 'locked'
            : 'initializing',
    };
    this.emit();
    return permissionLevel;
  }

  async requestPermissionsInContext(): Promise<LocationPermissionLevel> {
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    const fg = await Location.requestForegroundPermissionsAsync();

    if (fg.status !== Location.PermissionStatus.GRANTED) {
      this.snapshot = {
        ...this.snapshot,
        servicesEnabled,
        permissionLevel: 'denied',
        gpsStatus: 'permission_denied',
      };
      this.emit();
      return 'denied';
    }

    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const notificationPerm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      if (notificationPerm) {
        await PermissionsAndroid.request(notificationPerm);
      }
    }

    // Request "Always" contextual permission; degrade gracefully if user selects "While Using"
    const bg = await Location.requestBackgroundPermissionsAsync();
    const permissionLevel: LocationPermissionLevel =
      bg.status === Location.PermissionStatus.GRANTED ? 'always' : 'foreground_only';

    this.snapshot = {
      ...this.snapshot,
      servicesEnabled,
      permissionLevel,
      gpsStatus: !servicesEnabled
        ? 'unavailable'
        : this.snapshot.sample
          ? 'locked'
          : 'initializing',
    };
    this.emit();
    return permissionLevel;
  }

  async start(): Promise<void> {
    if (this.isRunning) {
      return;
    }
    this.isRunning = true;

    registerBackgroundLocationSink((sample, receivedAtMs) => {
      this.handleIncomingSample(sample, receivedAtMs);
    });

    this.appStateSub = AppState.addEventListener('change', this.handleAppStateChange);

    const permission = await this.refreshPermissionsAndServices();
    if (permission === 'undetermined') {
      await this.requestPermissionsInContext();
    }

    await this.seedLastKnownPosition();
    await this.ensureTrackingActive();
  }

  async stop(): Promise<void> {
    this.isRunning = false;
    registerBackgroundLocationSink(null);
    this.appStateSub?.remove();
    this.appStateSub = null;
    await this.teardownWatchers();
  }

  private handleAppStateChange = (nextState: AppStateStatus): void => {
    if (nextState === 'active' && this.isRunning) {
      void this.refreshPermissionsAndServices().then(() => this.ensureTrackingActive());
    }
  };

  private async seedLastKnownPosition(): Promise<void> {
    const { permissionLevel, servicesEnabled } = this.snapshot;
    if (
      !servicesEnabled ||
      (permissionLevel !== 'always' && permissionLevel !== 'foreground_only')
    ) {
      return;
    }

    try {
      const lastKnown = await Location.getLastKnownPositionAsync({
        maxAge: 120_000,
      });
      if (lastKnown) {
        this.handleIncomingSample(normalizeLocationObject(lastKnown), Date.now());
      }
    } catch {
      // Non-fatal: live stream will deliver first fix shortly
    }
  }

  private handleIncomingSample(sample: LocationSample, receivedAtMs: number): void {
    const prevMode = this.snapshot.polling.mode;
    const nextPolling: AdaptivePollingState = stepAdaptivePollingState(this.snapshot.polling, {
      speedKmh: sample.speedKmh,
      headingDeg: sample.heading,
      accuracyM: sample.accuracy,
      timestampMs: receivedAtMs,
    });

    this.snapshot = {
      ...this.snapshot,
      servicesEnabled: true,
      gpsStatus: 'locked',
      sample,
      polling: nextPolling,
      lastReceivedAtMs: receivedAtMs,
    };
    this.emit();

    if (this.isRunning && nextPolling.mode !== prevMode) {
      void this.ensureTrackingActive();
    }
  }

  private async teardownWatchers(): Promise<void> {
    if (this.foregroundSub) {
      this.foregroundSub.remove();
      this.foregroundSub = null;
    }

    try {
      const hasStarted = await Location.hasStartedLocationUpdatesAsync(LOCATION_CONFIG.taskName);
      if (hasStarted) {
        await Location.stopLocationUpdatesAsync(LOCATION_CONFIG.taskName);
      }
    } catch {
      // Ignore if task was never started on this platform/session
    }

    this.activeTrackingMode = 'none';
    this.activePollingConfigMode = null;
  }

  async ensureTrackingActive(): Promise<void> {
    if (!this.isRunning || this.isReconfiguring) {
      return;
    }

    const { permissionLevel, servicesEnabled, polling } = this.snapshot;
    if (
      !servicesEnabled ||
      (permissionLevel !== 'always' && permissionLevel !== 'foreground_only')
    ) {
      await this.teardownWatchers();
      return;
    }

    const desiredTrackingMode =
      permissionLevel === 'always' ? 'background_task' : 'foreground_watch';

    if (
      this.activeTrackingMode === desiredTrackingMode &&
      this.activePollingConfigMode === polling.mode
    ) {
      return;
    }

    this.isReconfiguring = true;
    try {
      const isMoving = polling.mode === 'moving';
      const accuracy = isMoving ? Location.Accuracy.BestForNavigation : Location.Accuracy.Balanced;

      if (desiredTrackingMode === 'background_task') {
        if (this.foregroundSub) {
          this.foregroundSub.remove();
          this.foregroundSub = null;
        }

        await Location.startLocationUpdatesAsync(LOCATION_CONFIG.taskName, {
          accuracy,
          timeInterval: polling.pollIntervalMs,
          distanceInterval: polling.distanceIntervalM,
          pausesUpdatesAutomatically: false,
          showsBackgroundLocationIndicator: true,
          activityType: Location.ActivityType.AutomotiveNavigation,
          foregroundService: {
            notificationTitle: 'PackSync Ride Active',
            notificationBody: isMoving
              ? 'Tracking pack position (3s active ride cadence)'
              : 'Tracking pack position (15s battery-saver cadence)',
            notificationColor: THEME.ok,
            killServiceOnDestroy: true,
          },
        });
      } else {
        const hasStartedBg = await Location.hasStartedLocationUpdatesAsync(
          LOCATION_CONFIG.taskName,
        );
        if (hasStartedBg) {
          await Location.stopLocationUpdatesAsync(LOCATION_CONFIG.taskName);
        }
        if (this.foregroundSub) {
          this.foregroundSub.remove();
          this.foregroundSub = null;
        }

        this.foregroundSub = await Location.watchPositionAsync(
          {
            accuracy,
            timeInterval: polling.pollIntervalMs,
            distanceInterval: polling.distanceIntervalM,
          },
          (raw) => {
            this.handleIncomingSample(normalizeLocationObject(raw), Date.now());
          },
        );
      }

      this.activeTrackingMode = desiredTrackingMode;
      this.activePollingConfigMode = polling.mode;
    } catch {
      this.snapshot = {
        ...this.snapshot,
        gpsStatus: 'unavailable',
      };
      this.emit();
    } finally {
      this.isReconfiguring = false;
    }
  }
}

export const locationService = new LocationService();
