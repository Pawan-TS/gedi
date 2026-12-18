import { Callout, PointAnnotation } from '@rnmapbox/maps';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { THEME } from '@/config/constants';
import type { RiderRole } from '@/types/events';
import type { PackRiderState } from '@/types/ride';

interface RiderMarkerProps {
  rider: PackRiderState;
}

function getRoleLetter(role: RiderRole): string {
  if (role === 'lead') return 'L';
  if (role === 'sweep') return 'S';
  return 'R';
}

function getRoleColor(role: RiderRole, isGhost: boolean): string {
  if (isGhost) return THEME.ghost;
  if (role === 'lead') return THEME.ok;
  if (role === 'sweep') return THEME.warning;
  return THEME.textPrimary;
}

export function RiderMarker({ rider }: RiderMarkerProps) {
  const badgeColor = getRoleColor(rider.role, rider.isGhost);
  const letter = getRoleLetter(rider.role);
  const statusSubtitle = rider.isGhost
    ? `${rider.role.toUpperCase()} · Ghost (signal lost)`
    : `${rider.role.toUpperCase()} · ${Math.round(rider.speedKmh)} km/h`;

  return (
    <PointAnnotation
      id={`rider-${rider.userId}`}
      coordinate={[rider.lng, rider.lat]}
      anchor={{ x: 0.5, y: 0.5 }}
    >
      <View style={[styles.wrapper, rider.isGhost && styles.ghostWrapper]}>
        <View
          style={[
            styles.badge,
            {
              backgroundColor: badgeColor,
              borderColor: rider.isGhost ? THEME.textSecondary : THEME.background,
            },
          ]}
        >
          <Text style={styles.letter}>{letter}</Text>
        </View>
        <View style={[styles.nameTag, rider.isGhost && styles.ghostNameTag]}>
          <Text style={styles.nameText} numberOfLines={1}>
            {rider.displayName}
          </Text>
        </View>
      </View>
      <Callout title={`${rider.displayName} (${statusSubtitle})`} />
    </PointAnnotation>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: 2,
  },
  ghostWrapper: {
    opacity: 0.62,
  },
  badge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    color: THEME.background,
    fontSize: 17,
    fontWeight: '900',
  },
  nameTag: {
    maxWidth: 92,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    borderWidth: 1,
    borderColor: THEME.border,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  ghostNameTag: {
    borderColor: THEME.ghost,
  },
  nameText: {
    color: THEME.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
});
