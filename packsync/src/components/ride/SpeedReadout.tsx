import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { THEME } from '@/config/constants';
import type { GpsSignalStatus, PollingMode } from '@/types/location';

interface SpeedReadoutProps {
  speedKmh: number | null;
  gpsStatus: GpsSignalStatus;
  pollingMode: PollingMode;
}

export function SpeedReadout({ speedKmh, gpsStatus, pollingMode }: SpeedReadoutProps) {
  const displaySpeed =
    gpsStatus === 'locked' && speedKmh != null ? Math.round(speedKmh).toString() : '--';

  return (
    <View style={styles.card} accessible accessibilityRole="text">
      <Text
        style={[styles.speedValue, gpsStatus !== 'locked' && styles.speedMuted]}
        allowFontScaling
        maxFontSizeMultiplier={1.2}
        numberOfLines={1}
      >
        {displaySpeed}
      </Text>
      <View style={styles.metaColumn}>
        <Text style={styles.unitLabel} allowFontScaling maxFontSizeMultiplier={1.25}>
          KM/H
        </Text>
        <Text
          style={[
            styles.modeBadge,
            { color: pollingMode === 'moving' ? THEME.ok : THEME.textSecondary },
          ]}
          allowFontScaling
          maxFontSizeMultiplier={1.25}
        >
          {pollingMode === 'moving' ? 'ACTIVE' : 'IDLE'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: 'rgba(0, 0, 0, 0.88)',
    borderWidth: 2,
    borderColor: THEME.border,
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 10,
  },
  speedValue: {
    color: THEME.textPrimary,
    fontSize: 78, // >= 72sp glove-glanceable speed requirement
    lineHeight: 84,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -2,
  },
  speedMuted: {
    color: THEME.ghost,
  },
  metaColumn: {
    justifyContent: 'flex-end',
    gap: 4,
  },
  unitLabel: {
    color: THEME.textSecondary,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1,
  },
  modeBadge: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
});
