import { useKeepAwake } from 'expo-keep-awake';
import { Redirect, useRouter } from 'expo-router';
import { Crosshair, LogOut, MapPin, Navigation, Settings, Users } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PackMapView } from '@/components/map/PackMapView';
import { DestinationSearchDrawer } from '@/components/preRide/DestinationSearchDrawer';
import { AlertOverlay } from '@/components/ride/AlertOverlay';
import { HoldUpButton } from '@/components/ride/HoldUpButton';
import { SpeedReadout } from '@/components/ride/SpeedReadout';
import { SpreadHud } from '@/components/ride/SpreadHud';
import { StatusTopBar } from '@/components/ride/StatusTopBar';
import { VoipControls } from '@/components/ride/VoipControls';
import { THEME } from '@/config/constants';
import { useDeviceBattery } from '@/hooks/useDeviceBattery';
import { useLocationPipeline } from '@/hooks/useLocationPipeline';
import { useMinuteClock } from '@/hooks/useMinuteClock';
import { usePackRealtime } from '@/hooks/usePackRealtime';
import { useVoipIntercom } from '@/hooks/useVoipIntercom';
import { formatDistanceCompact, haversineDistanceMeters } from '@/services/geo/haversine';
import { realtimeService } from '@/services/realtime/realtimeService';
import { rideRoomService } from '@/services/rideRoom/rideRoomService';
import { computePackSpread } from '@/services/spread/packSpread';
import { voipService } from '@/services/voip/voipService';
import { useAlertStore } from '@/store/alertStore';
import { usePackStore } from '@/store/packStore';
import { useRideStore } from '@/store/rideStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { SavedDestination } from '@/types/places';

export default function RideScreen() {
  useKeepAwake();
  const router = useRouter();

  const hasAcceptedLocationConsent = useSettingsStore((state) => state.hasAcceptedLocationConsent);
  const displayName = useSettingsStore((state) => state.displayName);
  const spreadThresholdMeters = useSettingsStore((state) => state.spreadAlertThresholdMeters);
  const activeRide = useRideStore((state) => state.activeRide);
  const sessionUserId = useRideStore((state) => state.sessionUserId);
  const clearActiveRide = useRideStore((state) => state.clearActiveRide);
  const destination = useRideStore((state) => state.destination);
  const setDestination = useRideStore((state) => state.setDestination);
  const clearDestination = useRideStore((state) => state.clearDestination);

  const ridersMap = usePackStore((state) => state.riders);
  const clearPack = usePackStore((state) => state.clearPack);

  const holdUpAlert = useAlertStore((state) => state.holdUpAlert);
  const spreadAlert = useAlertStore((state) => state.spreadAlert);
  const acknowledgeHoldUp = useAlertStore((state) => state.acknowledgeHoldUp);
  const acknowledgeSpread = useAlertStore((state) => state.acknowledgeSpread);
  const resetAlerts = useAlertStore((state) => state.resetAlerts);

  const packRiders = useMemo(() => Object.values(ridersMap), [ridersMap]);

  const handleRemoteRideEnd = useCallback(() => {
    router.replace('/lobby');
  }, [router]);

  const { connectionStatus, watchdogNowMs } = usePackRealtime(
    activeRide,
    sessionUserId,
    handleRemoteRideEnd,
  );

  const { voipState, micMode, toggleMute, toggleMicMode, handlePttPressIn, handlePttPressOut } =
    useVoipIntercom(activeRide, sessionUserId);

  const { snapshot, requestPermissions, openSystemSettings } = useLocationPipeline(
    hasAcceptedLocationConsent,
  );
  const batteryPercent = useDeviceBattery();
  const clockText = useMinuteClock();

  const [followUser, setFollowUser] = useState(true);
  const [searchVisible, setSearchVisible] = useState(false);
  const [focusDestinationNonce, setFocusDestinationNonce] = useState(0);
  const [dismissedBgHint, setDismissedBgHint] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const sample = snapshot.sample;
  const isPreRideStationary = (sample?.speedKmh ?? 0) <= 5;

  const straightLineDistanceText = useMemo(() => {
    if (!sample || !destination) {
      return null;
    }
    const meters = haversineDistanceMeters(
      { latitude: sample.latitude, longitude: sample.longitude },
      { latitude: destination.latitude, longitude: destination.longitude },
    );
    return formatDistanceCompact(meters);
  }, [sample, destination]);

  const leadSpread = useMemo(() => {
    if (!activeRide || !sessionUserId || activeRide.role !== 'lead') {
      return null;
    }
    return computePackSpread({
      selfUserId: sessionUserId,
      selfRole: activeRide.role,
      selfDisplayName: displayName,
      selfSample: sample,
      selfGpsLocked: snapshot.gpsStatus === 'locked',
      riders: packRiders,
      nowMs: watchdogNowMs,
    });
  }, [
    activeRide,
    sessionUserId,
    displayName,
    sample,
    snapshot.gpsStatus,
    packRiders,
    watchdogNowMs,
  ]);

  const handleTriggerHoldUp = useCallback(async () => {
    if (!activeRide || !sessionUserId) {
      return false;
    }
    return realtimeService.broadcastAlert(activeRide.id, {
      v: 1,
      userId: sessionUserId,
      role: activeRide.role,
      alertType: 'HOLD_UP',
      sentAt: Date.now(),
    });
  }, [activeRide, sessionUserId]);

  if (!hasAcceptedLocationConsent) {
    return <Redirect href="/" />;
  }

  const handleSelectDestination = (next: SavedDestination) => {
    setDestination(next);
    setFocusDestinationNonce((n) => n + 1);
  };

  const handleLeaveOrEndRide = async () => {
    if (!activeRide || !sessionUserId) {
      router.replace('/lobby');
      return;
    }
    if (!confirmLeave) {
      setConfirmLeave(true);
      setTimeout(() => setConfirmLeave(false), 4000);
      return;
    }

    setLeaving(true);
    try {
      const isHost = activeRide.hostId === sessionUserId;
      if (isHost) {
        await realtimeService.broadcastRideEnd({
          v: 1,
          userId: sessionUserId,
          sentAt: Date.now(),
        });
      } else {
        await realtimeService.broadcastLeave({
          v: 1,
          userId: sessionUserId,
          role: activeRide.role,
          sentAt: Date.now(),
        });
      }
      await rideRoomService.leaveRide(activeRide.id).catch(() => {
        // Offline leave still clears local ride state cleanly
      });
    } finally {
      await Promise.allSettled([realtimeService.disconnect(), voipService.disconnect()]);
      clearActiveRide();
      clearPack();
      resetAlerts();
      setLeaving(false);
      router.replace('/lobby');
    }
  };

  const showDeniedBanner =
    snapshot.permissionLevel === 'denied' || snapshot.permissionLevel === 'undetermined';
  const showUnavailableBanner = !showDeniedBanner && !snapshot.servicesEnabled;
  const showForegroundOnlyHint =
    !showDeniedBanner &&
    !showUnavailableBanner &&
    snapshot.permissionLevel === 'foreground_only' &&
    !dismissedBgHint;

  return (
    <View style={styles.root}>
      <PackMapView
        sample={sample}
        destination={destination}
        packRiders={packRiders}
        nowMs={watchdogNowMs}
        followUser={followUser}
        onFollowUserChange={setFollowUser}
        focusDestinationNonce={focusDestinationNonce}
      />

      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <View style={styles.topSection} pointerEvents="box-none">
          <StatusTopBar
            gpsStatus={snapshot.gpsStatus}
            permissionLevel={snapshot.permissionLevel}
            polling={snapshot.polling}
            batteryPercent={batteryPercent}
            clockText={clockText}
            ridePin={activeRide?.pin ?? null}
            packCount={packRiders.length}
            realtimeStatus={connectionStatus}
            voipConnectionState={activeRide ? voipState.connectionState : undefined}
            voipRouteLabel={voipState.audioRouteLabel}
          />

          {showDeniedBanner ? (
            <View style={styles.inlineAlertCard}>
              <View style={styles.inlineAlertTextWrap}>
                <Text style={styles.inlineAlertTitle} allowFontScaling maxFontSizeMultiplier={1.25}>
                  Location Permission Needed
                </Text>
                <Text style={styles.inlineAlertBody} allowFontScaling maxFontSizeMultiplier={1.25}>
                  Allow location access so PackSync can lock onto GPS and read speed.
                </Text>
              </View>
              <View style={styles.inlineAlertActions}>
                <Pressable
                  onPress={() => void requestPermissions()}
                  style={({ pressed }) => [styles.alertBtnPrimary, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <Text
                    style={styles.alertBtnPrimaryText}
                    allowFontScaling
                    maxFontSizeMultiplier={1.2}
                  >
                    Grant GPS
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void openSystemSettings()}
                  style={({ pressed }) => [styles.alertBtnSecondary, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Open System Settings"
                >
                  <Settings size={20} color={THEME.textPrimary} />
                </Pressable>
              </View>
            </View>
          ) : null}

          {showUnavailableBanner ? (
            <View style={styles.inlineAlertCard}>
              <View style={styles.inlineAlertTextWrap}>
                <Text style={styles.inlineAlertTitle} allowFontScaling maxFontSizeMultiplier={1.25}>
                  GPS Services Disabled
                </Text>
                <Text style={styles.inlineAlertBody} allowFontScaling maxFontSizeMultiplier={1.25}>
                  Enable phone Location Services to track speed and position.
                </Text>
              </View>
              <Pressable
                onPress={() => void openSystemSettings()}
                style={({ pressed }) => [styles.alertBtnPrimary, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                <Text
                  style={styles.alertBtnPrimaryText}
                  allowFontScaling
                  maxFontSizeMultiplier={1.2}
                >
                  Settings
                </Text>
              </Pressable>
            </View>
          ) : null}

          {showForegroundOnlyHint ? (
            <View style={[styles.inlineAlertCard, styles.warningBorder]}>
              <View style={styles.inlineAlertTextWrap}>
                <Text
                  style={styles.inlineWarningTitle}
                  allowFontScaling
                  maxFontSizeMultiplier={1.2}
                >
                  Foreground-Only Tracking
                </Text>
                <Text style={styles.inlineAlertBody} allowFontScaling maxFontSizeMultiplier={1.25}>
                  Set Location to &ldquo;Always&rdquo; so GPS continues with screen off.
                </Text>
              </View>
              <View style={styles.inlineAlertActions}>
                <Pressable
                  onPress={() => void openSystemSettings()}
                  style={({ pressed }) => [styles.alertBtnSecondary, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <Text
                    style={styles.alertBtnSecondaryText}
                    allowFontScaling
                    maxFontSizeMultiplier={1.2}
                  >
                    Allow Always
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setDismissedBgHint(true)}
                  style={({ pressed }) => [styles.alertBtnSecondary, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <Text
                    style={styles.alertBtnSecondaryText}
                    allowFontScaling
                    maxFontSizeMultiplier={1.2}
                  >
                    OK
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.bottomSection} pointerEvents="box-none">
          {leadSpread ? (
            <SpreadHud
              spread={leadSpread}
              thresholdMeters={spreadThresholdMeters}
              isExceeded={spreadAlert.isExceeded}
            />
          ) : null}

          {activeRide?.role === 'sweep' ? (
            <HoldUpButton onTriggerHoldUp={handleTriggerHoldUp} />
          ) : null}

          {activeRide ? (
            <VoipControls
              voipState={voipState}
              micMode={micMode}
              onToggleMute={toggleMute}
              onToggleMicMode={toggleMicMode}
              onPttPressIn={handlePttPressIn}
              onPttPressOut={handlePttPressOut}
            />
          ) : null}

          {activeRide ? (
            <VoipControls
              voipState={voipState}
              micMode={micMode}
              onToggleMute={toggleMute}
              onToggleMicMode={toggleMicMode}
              onPttPressIn={handlePttPressIn}
              onPttPressOut={handlePttPressOut}
            />
          ) : null}

          {destination ? (
            <View style={styles.destinationPill}>
              <MapPin size={18} color={THEME.ok} strokeWidth={2.5} />
              <Text
                style={styles.destinationName}
                numberOfLines={1}
                allowFontScaling
                maxFontSizeMultiplier={1.25}
              >
                {destination.name}
              </Text>
              {straightLineDistanceText ? (
                <Text
                  style={styles.destinationDistance}
                  allowFontScaling
                  maxFontSizeMultiplier={1.2}
                >
                  {straightLineDistanceText}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.bottomControlsRow} pointerEvents="box-none">
            <SpeedReadout
              speedKmh={sample ? sample.speedKmh : null}
              gpsStatus={snapshot.gpsStatus}
              pollingMode={snapshot.polling.mode}
            />

            <View style={styles.actionButtons} pointerEvents="box-none">
              {!followUser ? (
                <Pressable
                  onPress={() => setFollowUser(true)}
                  style={({ pressed }) => [
                    styles.controlButton,
                    styles.recenterButton,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Re-center map on rider"
                >
                  <Crosshair size={26} color={THEME.background} strokeWidth={2.5} />
                </Pressable>
              ) : null}

              {!activeRide ? (
                <Pressable
                  onPress={() => {
                    if (isPreRideStationary) {
                      setSearchVisible(true);
                    }
                  }}
                  disabled={!isPreRideStationary}
                  style={({ pressed }) => [
                    styles.controlButton,
                    !isPreRideStationary && styles.controlDisabled,
                    pressed && isPreRideStationary && styles.pressed,
                  ]}
                  accessibilityRole="button"
                >
                  <Navigation
                    size={26}
                    color={isPreRideStationary ? THEME.ok : THEME.ghost}
                    strokeWidth={2.4}
                  />
                  <Text
                    style={[styles.controlLabel, !isPreRideStationary && styles.controlLabelMuted]}
                    allowFontScaling
                    maxFontSizeMultiplier={1.15}
                  >
                    DEST
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => void handleLeaveOrEndRide()}
                disabled={leaving}
                style={({ pressed }) => [
                  styles.controlButton,
                  confirmLeave ? styles.leaveConfirmButton : styles.lobbyButton,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={activeRide ? 'Leave or end ride' : 'Open pack lobby'}
              >
                {activeRide ? (
                  <LogOut
                    size={26}
                    color={confirmLeave ? THEME.background : THEME.alert}
                    strokeWidth={2.4}
                  />
                ) : (
                  <Users size={26} color={THEME.ok} strokeWidth={2.4} />
                )}
                <Text
                  style={[
                    styles.controlLabel,
                    activeRide && !confirmLeave && { color: THEME.alert },
                    confirmLeave && { color: THEME.background },
                  ]}
                  allowFontScaling
                  maxFontSizeMultiplier={1.15}
                >
                  {activeRide ? (confirmLeave ? 'SURE?' : 'END') : 'PACK'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </SafeAreaView>

      <AlertOverlay
        holdUpAlert={holdUpAlert}
        spreadAlertVisible={activeRide?.role === 'lead' && spreadAlert.activeBannerVisible}
        spreadDistanceText={leadSpread?.formattedDistance ?? '--'}
        thresholdMeters={spreadThresholdMeters}
        onAcknowledgeHoldUp={acknowledgeHoldUp}
        onAcknowledgeSpread={acknowledgeSpread}
      />

      <DestinationSearchDrawer
        visible={searchVisible}
        biasCoordinate={sample ? { latitude: sample.latitude, longitude: sample.longitude } : null}
        currentDestination={destination}
        onSelectDestination={handleSelectDestination}
        onClearDestination={clearDestination}
        onClose={() => setSearchVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'space-between',
  },
  topSection: {
    gap: 10,
  },
  inlineAlertCard: {
    marginHorizontal: 16,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(12, 12, 14, 0.94)',
    borderWidth: 2,
    borderColor: THEME.alert,
    gap: 12,
  },
  warningBorder: {
    borderColor: THEME.warning,
  },
  inlineAlertTextWrap: {
    gap: 3,
  },
  inlineAlertTitle: {
    color: THEME.alert,
    fontSize: 16,
    fontWeight: '800',
  },
  inlineWarningTitle: {
    color: THEME.warning,
    fontSize: 15,
    fontWeight: '800',
  },
  inlineAlertBody: {
    color: THEME.textPrimary,
    fontSize: 14,
    lineHeight: 20,
  },
  inlineAlertActions: {
    flexDirection: 'row',
    gap: 12,
  },
  alertBtnPrimary: {
    minHeight: 64,
    minWidth: 120,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: THEME.ok,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBtnPrimaryText: {
    color: THEME.background,
    fontSize: 16,
    fontWeight: '800',
  },
  alertBtnSecondary: {
    minHeight: 64,
    minWidth: 64,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: THEME.surfaceElevated,
    borderWidth: 1.5,
    borderColor: THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBtnSecondaryText: {
    color: THEME.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  bottomSection: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 12,
  },
  destinationPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(12, 12, 14, 0.92)',
    borderWidth: 1.5,
    borderColor: THEME.ok,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  destinationName: {
    flexShrink: 1,
    color: THEME.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  destinationDistance: {
    color: THEME.ok,
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  bottomControlsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  actionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  controlButton: {
    minWidth: 68,
    minHeight: 72,
    borderRadius: 18,
    backgroundColor: 'rgba(12, 12, 14, 0.94)',
    borderWidth: 2,
    borderColor: THEME.ok,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    gap: 2,
  },
  lobbyButton: {
    borderColor: THEME.border,
  },
  leaveConfirmButton: {
    backgroundColor: THEME.alert,
    borderColor: THEME.alert,
  },
  recenterButton: {
    backgroundColor: THEME.ok,
    borderColor: THEME.ok,
  },
  controlDisabled: {
    borderColor: THEME.border,
    opacity: 0.55,
  },
  controlLabel: {
    color: THEME.ok,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  controlLabelMuted: {
    color: THEME.ghost,
  },
  pressed: {
    opacity: 0.8,
  },
});
