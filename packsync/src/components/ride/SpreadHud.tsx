import { ArrowLeftRight, Radio } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { THEME } from '@/config/constants';
import { formatDistanceCompact } from '@/services/geo/haversine';
import type { PackSpreadResult } from '@/services/spread/packSpread';

interface SpreadHudProps {
  spread: PackSpreadResult;
  thresholdMeters: number;
  isExceeded: boolean;
}

export function SpreadHud({ spread, thresholdMeters, isExceeded }: SpreadHudProps) {
  let accentColor: string = THEME.ok;
  let badgeText = `MAX ${formatDistanceCompact(thresholdMeters)}`;

  if (spread.status === 'no_sweep') {
    accentColor = THEME.ghost;
    badgeText = 'NO SWEEP';
  } else if (spread.status === 'no_lead') {
    accentColor = THEME.ghost;
    badgeText = 'NO GPS';
  } else if (spread.status === 'last_known') {
    accentColor = THEME.warning;
    badgeText = spread.sweepIsGhost ? 'LAST KNOWN · GHOST' : 'LAST KNOWN';
  } else if (isExceeded) {
    accentColor = THEME.alert;
    badgeText = `OVER ${formatDistanceCompact(thresholdMeters)}`;
  }

  return (
    <View
      style={[
        styles.card,
        {
          borderColor:
            spread.status === 'last_known'
              ? THEME.warning
              : isExceeded && spread.status === 'live'
                ? THEME.alert
                : THEME.border,
        },
      ]}
      accessible
      accessibilityRole="text"
    >
      <View style={styles.leftColumn}>
        <View style={styles.captionRow}>
          <ArrowLeftRight size={14} color={accentColor} strokeWidth={2.5} />
          <Text style={styles.caption} allowFontScaling maxFontSizeMultiplier={1.2}>
            SPREAD · STRAIGHT-LINE
          </Text>
        </View>
        <Text
          style={[styles.distanceValue, { color: accentColor }]}
          allowFontScaling
          maxFontSizeMultiplier={1.2}
          numberOfLines={1}
        >
          {spread.formattedDistance}
        </Text>
      </View>

      <View style={[styles.badge, { borderColor: accentColor }]}>
        {spread.status === 'last_known' ? (
          <Radio size={14} color={accentColor} strokeWidth={2.4} />
        ) : null}
        <Text
          style={[styles.badgeText, { color: accentColor }]}
          allowFontScaling
          maxFontSizeMultiplier={1.15}
        >
          {badgeText}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(12, 12, 14, 0.94)',
    borderWidth: 2,
    borderColor: THEME.border,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  leftColumn: {
    gap: 2,
    flexShrink: 1,
  },
  captionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  caption: {
    color: THEME.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  distanceValue: {
    fontSize: 30,
    lineHeight: 34,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    backgroundColor: THEME.background,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
    fontVariant: ['tabular-nums'],
  },
});
