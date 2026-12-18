import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';

import { GHOST_CONFIG, SPREAD_CONFIG, TTS_CONFIG } from '@/config/constants';
import { evaluateGhostStates } from '@/services/ghostWatchdog/ghostWatchdog';
import { locationService } from '@/services/location/locationService';
import {
  realtimeService,
  type RealtimeConnectionStatus,
} from '@/services/realtime/realtimeService';
import { rideRoomService } from '@/services/rideRoom/rideRoomService';
import { computePackSpread, formatSpreadSpeechThreshold } from '@/services/spread/packSpread';
import { ttsService } from '@/services/tts/ttsService';
import { useAlertStore } from '@/store/alertStore';
import { usePackStore } from '@/store/packStore';
import { useRideStore } from '@/store/rideStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { ActiveRide } from '@/types/ride';

export function usePackRealtime(
  activeRide: ActiveRide | null,
  sessionUserId: string | null,
  onRideEndedRemotely?: () => void,
) {
  const [connectionStatus, setConnectionStatus] =
    useState<RealtimeConnectionStatus>('disconnected');
  const [watchdogNowMs, setWatchdogNowMs] = useState<number>(() => Date.now());
  const lastMemberRefreshRef = useRef<number>(0);

  const ensureRideScope = usePackStore((state) => state.ensureRideScope);
  const setMembers = usePackStore((state) => state.setMembers);
  const upsertPosition = usePackStore((state) => state.upsertPosition);
  const removeRider = usePackStore((state) => state.removeRider);

  useEffect(() => {
    if (!activeRide || !sessionUserId) {
      useAlertStore.getState().resetAlerts();
      void realtimeService.disconnect();
      return;
    }

    ensureRideScope(activeRide.id);
    useAlertStore.getState().ensureRideScope(activeRide.id);

    const evaluateLeadSpreadIfNeeded = (nowMs: number) => {
      if (activeRide.role !== 'lead') {
        return;
      }
      const locationSnapshot = locationService.getSnapshot();
      const packRiders = Object.values(usePackStore.getState().riders);
      const settings = useSettingsStore.getState();

      const spread = computePackSpread({
        selfUserId: sessionUserId,
        selfRole: activeRide.role,
        selfDisplayName: settings.displayName,
        selfSample: locationSnapshot.sample,
        selfGpsLocked: locationSnapshot.gpsStatus === 'locked',
        riders: packRiders,
        nowMs,
      });

      const thresholdMeters = settings.spreadAlertThresholdMeters;
      const shouldSpeak = useAlertStore
        .getState()
        .evaluateLeadSpread(spread, thresholdMeters, nowMs);

      if (shouldSpeak) {
        ttsService.enqueue(
          {
            dedupeKey: `pack-spread:${activeRide.id}`,
            text: `Pack spread exceeded ${formatSpreadSpeechThreshold(thresholdMeters)}`,
            priority: 'high',
          },
          TTS_CONFIG.spreadDebounceMs,
        );
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      }
    };

    const refreshMembers = () => {
      const now = Date.now();
      if (now - lastMemberRefreshRef.current < 5_000) {
        return;
      }
      lastMemberRefreshRef.current = now;
      void rideRoomService
        .fetchRideMembers(activeRide.id)
        .then(setMembers)
        .catch(() => {
          // Silent fallback: cached MMKV member names remain intact
        });
    };

    refreshMembers();

    void realtimeService.connect(activeRide.id, {
      onStatusChange: setConnectionStatus,
      onPosition: (payload, receivedAtMs) => {
        if (payload.userId === sessionUserId) {
          return;
        }
        const state = usePackStore.getState();
        const hadMember = Boolean(state.membersById[payload.userId]);
        const wasGhost = Boolean(state.riders[payload.userId]?.isGhost);

        upsertPosition(payload, receivedAtMs);

        if (!hadMember) {
          refreshMembers();
        }
        if (wasGhost) {
          const updated = usePackStore.getState().riders[payload.userId];
          ttsService.enqueue({
            dedupeKey: `ghost-recover:${payload.userId}`,
            text: `Rider ${updated?.displayName ?? 'pack member'} back online`,
            priority: 'normal',
          });
        }

        evaluateLeadSpreadIfNeeded(receivedAtMs);
      },
      onAlert: (payload, receivedAtMs) => {
        if (payload.userId === sessionUserId) {
          return;
        }
        const packState = usePackStore.getState();
        const fallbackRoleLabel =
          payload.role === 'sweep' ? 'Sweep' : payload.role === 'lead' ? 'Lead' : 'Rider';
        const senderName =
          packState.membersById[payload.userId]?.displayName ??
          packState.riders[payload.userId]?.displayName ??
          fallbackRoleLabel;

        useAlertStore.getState().triggerHoldUp({
          id: `${payload.userId}:${payload.sentAt}`,
          senderUserId: payload.userId,
          senderName,
          senderRole: payload.role,
          receivedAtMs,
          expiresAtMs: receivedAtMs + SPREAD_CONFIG.holdUpOverlayAutoClearMs,
        });

        const speechText =
          payload.role === 'sweep' ? 'Hold up from Sweep' : `Hold up from ${senderName}`;
        ttsService.enqueue(
          {
            dedupeKey: `hold-up:${payload.userId}`,
            text: speechText,
            priority: 'high',
          },
          TTS_CONFIG.holdUpDebounceMs,
        );
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      },
      onLeave: (payload) => {
        removeRider(payload.userId);
        evaluateLeadSpreadIfNeeded(Date.now());
      },
      onRideEnd: () => {
        useRideStore.getState().clearActiveRide();
        usePackStore.getState().clearPack();
        useAlertStore.getState().resetAlerts();
        ttsService.enqueue({
          dedupeKey: `ride-end:${activeRide.id}`,
          text: 'Ride ended by host',
          priority: 'high',
        });
        onRideEndedRemotely?.();
      },
    });

    // Publish live positions throttled to adaptive polling cadence
    const unsubLocation = locationService.subscribe((snapshot) => {
      if (!snapshot.sample || snapshot.gpsStatus !== 'locked') {
        evaluateLeadSpreadIfNeeded(Date.now());
        return;
      }
      void realtimeService.publishPosition(
        {
          v: 1,
          userId: sessionUserId,
          role: activeRide.role,
          lat: snapshot.sample.latitude,
          lng: snapshot.sample.longitude,
          heading: snapshot.sample.heading,
          speedKmh: snapshot.sample.speedKmh,
          accuracy: snapshot.sample.accuracy,
          sentAt: snapshot.sample.timestampMs,
        },
        snapshot.polling.pollIntervalMs,
      );
      evaluateLeadSpreadIfNeeded(Date.now());
    });

    // Periodic Ghost watchdog & alert expiry evaluating receiver local clock
    const watchdogTimer = setInterval(() => {
      const nowMs = Date.now();
      useAlertStore.getState().expireHoldUpIfNeeded(nowMs);

      const currentRiders = usePackStore.getState().riders;
      const riderValues = Object.values(currentRiders);
      if (riderValues.length === 0) {
        return;
      }

      const result = evaluateGhostStates(currentRiders, nowMs);
      if (result.riders !== currentRiders) {
        usePackStore.getState().setRidersMap(result.riders);
      }
      if (Object.values(result.riders).some((r) => r.isGhost)) {
        setWatchdogNowMs(nowMs);
      }
      for (const transition of result.transitions) {
        if (transition.kind === 'entered_ghost') {
          ttsService.enqueue({
            dedupeKey: `ghost-drop:${transition.userId}`,
            text: `Rider ${transition.displayName} dropped connection`,
            priority: 'normal',
          });
        } else {
          ttsService.enqueue({
            dedupeKey: `ghost-recover:${transition.userId}`,
            text: `Rider ${transition.displayName} back online`,
            priority: 'normal',
          });
        }
      }

      evaluateLeadSpreadIfNeeded(nowMs);
    }, GHOST_CONFIG.watchdogTickMs);

    return () => {
      clearInterval(watchdogTimer);
      unsubLocation();
      useAlertStore.getState().resetAlerts();
      void realtimeService.disconnect();
    };
  }, [
    activeRide,
    sessionUserId,
    ensureRideScope,
    setMembers,
    upsertPosition,
    removeRider,
    onRideEndedRemotely,
  ]);

  return {
    connectionStatus,
    watchdogNowMs,
  };
}
