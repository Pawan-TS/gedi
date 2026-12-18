import { Battery, Clock, Navigation, Radio, ShieldAlert, Users } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { THEME } from '@/config/constants';
import type { RealtimeConnectionStatus } from '@/services/realtime/realtimeService';
import type { VoipConnectionState } from '@/services/voip/voipController';
import type {
  AdaptivePollingState,
  GpsSignalStatus,
  LocationPermissionLevel,
} from '@/types/location';

interface StatusTopBarProps {
  gpsStatus: GpsSignalStatus;
  permissionLevel: LocationPermissionLevel;
  polling: AdaptivePollingState;
  batteryPercent: number | null;
  clockText: string;
  ridePin?: string | null;
  packCount?: number;
  realtimeStatus?: RealtimeConnectionStatus;
  voipConnectionState?: VoipConnectionState | undefined;
  voipRouteLabel?: string | undefined;
}

export function StatusTopBar({
  gpsStatus,
  permissionLevel,
  polling,
  batteryPercent,
  clockText,
  ridePin,
  packCount = 0,
  realtimeStatus = 'disconnected',
  voipConnectionState,
  voipRouteLabel = 'AUDIO',
}: StatusTopBarProps) {
  const cadenceSeconds = Math.round(polling.pollIntervalMs / 1000);

  let gpsLabel = 'GPS INIT';
  let gpsColor: string = THEME.warning;

  if (gpsStatus === 'locked') {
    gpsLabel =
      permissionLevel === 'foreground_only' ? `FG ${cadenceSeconds}s` : `GPS ${cadenceSeconds}s`;
    gpsColor = permissionLevel === 'foreground_only' ? THEME.warning : THEME.ok;
  } else if (gpsStatus === 'permission_denied') {
    gpsLabel = 'NO PERM';
    gpsColor = THEME.alert;
  } else if (gpsStatus === 'unavailable') {
    gpsLabel = 'GPS OFF';
    gpsColor = THEME.alert;
  }

  const packColor =
    realtimeStatus === 'connected'
      ? THEME.ok
      : realtimeStatus === 'connecting'
        ? THEME.warning
        : THEME.ghost;

  let voipLabel = 'VOIP OFF';
  let voipColor: string = THEME.ghost;
  if (voipConnectionState === 'connected') {
    voipLabel = `VOIP ${voipRouteLabel}`;
    voipColor = THEME.ok;
  } else if (voipConnectionState === 'connecting' || voipConnectionState === 'reconnecting') {
    voipLabel = 'VOIP SYNC';
    voipColor = THEME.warning;
  } else if (voipConnectionState === 'offline_paused') {
    voipLabel = 'VOIP WAIT';
    voipColor = THEME.ghost;
  }

  return (
    <View style={styles.wrapper} pointerEvents="box-none">
      <View style={styles.container} pointerEvents="box-none">
        <View style={[styles.chip, { borderColor: gpsColor }]}>
          {gpsStatus === 'locked' ? (
            <Navigation size={18} color={gpsColor} strokeWidth={2.5} />
          ) : (
            <ShieldAlert size={18} color={gpsColor} strokeWidth={2.5} />
          )}
          <Text
            style={[styles.chipText, { color: gpsColor }]}
            allowFontScaling
            maxFontSizeMultiplier={1.25}
          >
            {gpsLabel}
          </Text>
        </View>

        <View style={styles.rightGroup}>
          <View style={styles.chip}>
            <Battery
              size={18}
              color={batteryPercent != null && batteryPercent <= 20 ? THEME.alert : THEME.ok}
              strokeWidth={2.2}
            />
            <Text style={styles.chipText} allowFontScaling maxFontSizeMultiplier={1.25}>
              {batteryPercent != null ? `${batteryPercent}%` : '--%'}
            </Text>
          </View>

          <View style={styles.chip}>
            <Clock size={18} color={THEME.textPrimary} strokeWidth={2.2} />
            <Text style={styles.chipText} allowFontScaling maxFontSizeMultiplier={1.25}>
              {clockText}
            </Text>
          </View>
        </View>
      </View>

      {ridePin ? (
        <View style={styles.packRow} pointerEvents="box-none">
          <View style={[styles.chip, { borderColor: packColor }]}>
            <Users size={16} color={packColor} strokeWidth={2.3} />
            <Text
              style={[styles.chipText, { color: packColor }]}
              allowFontScaling
              maxFontSizeMultiplier={1.2}
            >
              PIN {ridePin} · PACK {packCount + 1}
            </Text>
          </View>

          {voipConnectionState ? (
            <View style={[styles.chip, { borderColor: voipColor }]}>
              <Radio size={16} color={voipColor} strokeWidth={2.3} />
              <Text
                style={[styles.chipText, { color: voipColor }]}
                allowFontScaling
                maxFontSizeMultiplier={1.2}
              >
                {voipLabel}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 10,
  },
  packRow: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(12, 12, 14, 0.9)',
    borderWidth: 1.5,
    borderColor: THEME.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: {
    color: THEME.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.4,
  },
});
