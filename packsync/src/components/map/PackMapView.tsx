import {
  Callout,
  Camera,
  CustomLocationProvider,
  LineLayer,
  LocationPuck,
  MapView,
  PointAnnotation,
  ShapeSource,
  UserTrackingMode,
  type CameraStop,
} from '@rnmapbox/maps';
import { Flag } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { RiderMarker } from '@/components/map/RiderMarker';
import { MAP_CONFIG, THEME } from '@/config/constants';
import { getEnv } from '@/config/env';
import { projectGhostEndpoint } from '@/services/ghostWatchdog/ghostWatchdog';
import type { LocationSample } from '@/types/location';
import type { SavedDestination } from '@/types/places';
import type { PackRiderState } from '@/types/ride';

interface PackMapViewProps {
  sample: LocationSample | null;
  destination: SavedDestination | null;
  packRiders: PackRiderState[];
  nowMs: number;
  followUser: boolean;
  onFollowUserChange: (following: boolean) => void;
  focusDestinationNonce: number;
}

export function PackMapView({
  sample,
  destination,
  packRiders,
  nowMs,
  followUser,
  onFollowUserChange,
  focusDestinationNonce,
}: PackMapViewProps) {
  const cameraRef = useRef<React.ComponentRef<typeof Camera>>(null);
  const { mapboxAccessToken } = getEnv();

  const userCoordinate = sample
    ? ([sample.longitude, sample.latitude] as [number, number])
    : undefined;

  // Build GeoJSON dashed lines for all Ghost riders capped at 60s projected travel
  const ghostVectorsShape = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString>>(() => {
    const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];

    for (const rider of packRiders) {
      if (!rider.isGhost) {
        continue;
      }
      const projected = projectGhostEndpoint(rider, nowMs);
      if (!projected) {
        continue;
      }
      features.push({
        type: 'Feature',
        properties: { userId: rider.userId },
        geometry: {
          type: 'LineString',
          coordinates: [
            [rider.lng, rider.lat],
            [projected.longitude, projected.latitude],
          ],
        },
      });
    }

    return {
      type: 'FeatureCollection',
      features,
    };
  }, [packRiders, nowMs]);

  useEffect(() => {
    if (focusDestinationNonce === 0 || !destination) {
      return;
    }
    onFollowUserChange(false);
    const stop: CameraStop = {
      centerCoordinate: [destination.longitude, destination.latitude],
      zoomLevel: 14,
      pitch: 0,
      animationDuration: 550,
      animationMode: 'flyTo',
    };
    cameraRef.current?.setCamera(stop);
  }, [focusDestinationNonce, destination, onFollowUserChange]);

  const handleTrackingModeChange = useCallback(
    (event: {
      nativeEvent: {
        payload: {
          followUserLocation: boolean;
          followUserMode: UserTrackingMode | null;
        };
      };
    }) => {
      onFollowUserChange(event.nativeEvent.payload.followUserLocation);
    },
    [onFollowUserChange],
  );

  if (!mapboxAccessToken) {
    return (
      <View style={styles.missingTokenContainer}>
        <Text style={styles.missingTokenTitle} allowFontScaling maxFontSizeMultiplier={1.25}>
          Mapbox Token Missing
        </Text>
        <Text style={styles.missingTokenBody} allowFontScaling maxFontSizeMultiplier={1.3}>
          Set EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN in .env to render the dark OLED ride map.
        </Text>
      </View>
    );
  }

  return (
    <MapView
      style={styles.map}
      styleURL={MAP_CONFIG.darkStyleUrl}
      compassEnabled={false}
      scaleBarEnabled={false}
      pitchEnabled
      rotateEnabled
    >
      <Camera
        ref={cameraRef}
        defaultSettings={{
          centerCoordinate: userCoordinate ?? MAP_CONFIG.defaultIndiaCenter,
          zoomLevel: MAP_CONFIG.defaultZoom,
        }}
        followUserLocation={followUser}
        followUserMode={UserTrackingMode.FollowWithCourse}
        followZoomLevel={MAP_CONFIG.defaultZoom}
        followPitch={MAP_CONFIG.ridingPitch}
        onUserTrackingModeChange={handleTrackingModeChange}
      />

      {userCoordinate ? (
        <CustomLocationProvider
          coordinate={userCoordinate}
          {...(sample?.heading != null ? { heading: sample.heading } : {})}
        />
      ) : null}

      <LocationPuck
        visible={Boolean(userCoordinate)}
        puckBearing="course"
        puckBearingEnabled
        pulsing={{
          isEnabled: true,
          color: 'rgba(0, 255, 136, 0.28)',
          radius: 22,
        }}
      />

      <ShapeSource id="ghost-vectors-source" shape={ghostVectorsShape}>
        <LineLayer
          id="ghost-vectors-line"
          style={{
            lineColor: THEME.ghost,
            lineWidth: 3,
            lineDasharray: [2, 2],
            lineOpacity: 0.8,
            lineCap: 'round',
          }}
        />
      </ShapeSource>

      {packRiders.map((rider) => (
        <RiderMarker key={rider.userId} rider={rider} />
      ))}

      {destination ? (
        <PointAnnotation
          id={`dest-${destination.placeId}`}
          coordinate={[destination.longitude, destination.latitude]}
          anchor={{ x: 0.5, y: 1 }}
        >
          <View style={styles.destinationMarker}>
            <Flag size={18} color={THEME.background} strokeWidth={2.5} />
          </View>
          <Callout title={destination.name} />
        </PointAnnotation>
      ) : null}
    </MapView>
  );
}

const styles = StyleSheet.create({
  map: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  missingTokenContainer: {
    flex: 1,
    backgroundColor: THEME.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 10,
  },
  missingTokenTitle: {
    color: THEME.warning,
    fontSize: 20,
    fontWeight: '800',
  },
  missingTokenBody: {
    color: THEME.textSecondary,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  destinationMarker: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: THEME.ok,
    borderWidth: 3,
    borderColor: THEME.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
