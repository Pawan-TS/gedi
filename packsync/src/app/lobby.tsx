import { useRouter } from 'expo-router';
import { Compass, MapPin, Shield, Users } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DestinationSearchDrawer } from '@/components/preRide/DestinationSearchDrawer';
import { SPREAD_CONFIG, THEME } from '@/config/constants';
import { formatDistanceCompact } from '@/services/geo/haversine';
import { ensureAnonymousSession, isSupabaseConfigured } from '@/services/realtime/supabaseClient';
import { rideRoomService } from '@/services/rideRoom/rideRoomService';
import { usePackStore } from '@/store/packStore';
import { useRideStore } from '@/store/rideStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { RiderRole } from '@/types/events';

type LobbyMode = 'join' | 'create';

const ROLES: { value: RiderRole; letter: string; label: string; hint: string }[] = [
  { value: 'lead', letter: 'L', label: 'Lead', hint: 'Sets pack pace' },
  { value: 'rider', letter: 'R', label: 'Rider', hint: 'Pack member' },
  { value: 'sweep', letter: 'S', label: 'Sweep', hint: 'Holds the tail' },
];

export default function LobbyScreen() {
  const router = useRouter();

  const savedName = useSettingsStore((state) => state.displayName);
  const setSavedName = useSettingsStore((state) => state.setDisplayName);
  const spreadThresholdMeters = useSettingsStore((state) => state.spreadAlertThresholdMeters);
  const setSpreadThresholdMeters = useSettingsStore((state) => state.setSpreadAlertThresholdMeters);
  const voipMicMode = useSettingsStore((state) => state.voipMicMode);
  const setVoipMicMode = useSettingsStore((state) => state.setVoipMicMode);
  const voipMicMode = useSettingsStore((state) => state.voipMicMode);
  const setVoipMicMode = useSettingsStore((state) => state.setVoipMicMode);

  const destination = useRideStore((state) => state.destination);
  const setDestination = useRideStore((state) => state.setDestination);
  const clearDestination = useRideStore((state) => state.clearDestination);
  const setActiveRide = useRideStore((state) => state.setActiveRide);
  const setSessionUserId = useRideStore((state) => state.setSessionUserId);
  const clearActiveRide = useRideStore((state) => state.clearActiveRide);
  const clearPack = usePackStore((state) => state.clearPack);

  const [displayName, setDisplayName] = useState(savedName);
  const [mode, setMode] = useState<LobbyMode>('join');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<RiderRole>('rider');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchVisible, setSearchVisible] = useState(false);

  const supabaseReady = isSupabaseConfigured();

  const handleSubmit = async () => {
    const cleanName = displayName.trim();
    if (cleanName.length < 2 || cleanName.length > 24) {
      setErrorMessage('Enter a rider name between 2 and 24 characters.');
      return;
    }

    if (mode === 'join' && !/^[0-9]{4}$/.test(pin.trim())) {
      setErrorMessage('Enter the 4-digit ride PIN shared by your pack.');
      return;
    }

    if (!supabaseReady) {
      setErrorMessage(
        'Supabase keys are not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.',
      );
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setSavedName(cleanName);

    try {
      const session = await ensureAnonymousSession(cleanName);
      setSessionUserId(session.user.id);

      const ride =
        mode === 'create'
          ? await rideRoomService.createRide(cleanName, role, destination)
          : await rideRoomService.joinRideByPin(cleanName, pin, role);

      clearPack();
      setActiveRide(ride);
      router.replace('/ride');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to enter ride room.';
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRideSolo = () => {
    if (displayName.trim().length >= 2) {
      setSavedName(displayName.trim());
    }
    clearActiveRide();
    clearPack();
    router.replace('/ride');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Text style={styles.eyebrow} allowFontScaling maxFontSizeMultiplier={1.2}>
              PACKSYNC PRE-RIDE LOBBY
            </Text>
            <Text style={styles.title} allowFontScaling maxFontSizeMultiplier={1.25}>
              Sync Up Before Rollout
            </Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.label} allowFontScaling maxFontSizeMultiplier={1.2}>
              RIDER CALLSIGN
            </Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="e.g. Aarav / Tiger900"
              placeholderTextColor={THEME.ghost}
              maxLength={24}
              autoCapitalize="words"
              autoCorrect={false}
              style={styles.textInput}
              selectionColor={THEME.ok}
            />
          </View>

          <View style={styles.modeTabs}>
            <Pressable
              onPress={() => {
                setMode('join');
                setErrorMessage(null);
              }}
              style={[styles.modeTab, mode === 'join' && styles.modeTabActive]}
              accessibilityRole="button"
            >
              <Users size={20} color={mode === 'join' ? THEME.background : THEME.textPrimary} />
              <Text
                style={[styles.modeTabText, mode === 'join' && styles.modeTabTextActive]}
                allowFontScaling
                maxFontSizeMultiplier={1.2}
              >
                Join PIN
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setMode('create');
                setErrorMessage(null);
              }}
              style={[styles.modeTab, mode === 'create' && styles.modeTabActive]}
              accessibilityRole="button"
            >
              <Shield size={20} color={mode === 'create' ? THEME.background : THEME.textPrimary} />
              <Text
                style={[styles.modeTabText, mode === 'create' && styles.modeTabTextActive]}
                allowFontScaling
                maxFontSizeMultiplier={1.2}
              >
                Create Ride
              </Text>
            </Pressable>
          </View>

          {mode === 'join' ? (
            <View style={styles.section}>
              <Text style={styles.label} allowFontScaling maxFontSizeMultiplier={1.2}>
                4-DIGIT RIDE PIN
              </Text>
              <TextInput
                value={pin}
                onChangeText={(text) => setPin(text.replace(/[^0-9]/g, '').slice(0, 4))}
                placeholder="0000"
                placeholderTextColor={THEME.ghost}
                keyboardType="number-pad"
                maxLength={4}
                style={[styles.textInput, styles.pinInput]}
                selectionColor={THEME.ok}
              />
            </View>
          ) : (
            <View style={styles.section}>
              <Text style={styles.label} allowFontScaling maxFontSizeMultiplier={1.2}>
                MEETUP / DESTINATION (OPTIONAL)
              </Text>
              <Pressable
                onPress={() => setSearchVisible(true)}
                style={({ pressed }) => [styles.destButton, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                <MapPin size={22} color={THEME.ok} strokeWidth={2.3} />
                <Text
                  style={styles.destButtonText}
                  numberOfLines={1}
                  allowFontScaling
                  maxFontSizeMultiplier={1.2}
                >
                  {destination ? destination.name : 'Search dhaba, fuel pump, meetup...'}
                </Text>
              </Pressable>
            </View>
          )}

          <View style={styles.section}>
            <Text style={styles.label} allowFontScaling maxFontSizeMultiplier={1.2}>
              SELECT ROLE (1 LEAD & 1 SWEEP PER RIDE)
            </Text>
            <View style={styles.roleRow}>
              {ROLES.map((item) => {
                const selected = role === item.value;
                return (
                  <Pressable
                    key={item.value}
                    onPress={() => setRole(item.value)}
                    style={[styles.roleCard, selected && styles.roleCardSelected]}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.roleLetter, selected && styles.roleLetterSelected]}>
                      {item.letter}
                    </Text>
                    <Text style={styles.roleTitle} allowFontScaling maxFontSizeMultiplier={1.2}>
                      {item.label}
                    </Text>
                    <Text style={styles.roleHint} allowFontScaling maxFontSizeMultiplier={1.15}>
                      {item.hint}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {role === 'lead' ? (
            <View style={styles.section}>
              <Text style={styles.label} allowFontScaling maxFontSizeMultiplier={1.2}>
                LEAD SPREAD ALERT THRESHOLD (STRAIGHT-LINE)
              </Text>
              <View style={styles.thresholdRow}>
                {SPREAD_CONFIG.thresholdOptionsMeters.map((meters) => {
                  const selected = spreadThresholdMeters === meters;
                  return (
                    <Pressable
                      key={meters}
                      onPress={() => setSpreadThresholdMeters(meters)}
                      style={[styles.thresholdChip, selected && styles.thresholdChipSelected]}
                      accessibilityRole="button"
                    >
                      <Text
                        style={[
                          styles.thresholdChipText,
                          selected && styles.thresholdChipTextSelected,
                        ]}
                        allowFontScaling
                        maxFontSizeMultiplier={1.2}
                      >
                        {formatDistanceCompact(meters)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.label} allowFontScaling maxFontSizeMultiplier={1.2}>
              INTERCOM MIC MODE (OPUS 12 KBPS · DTX)
            </Text>
            <View style={styles.thresholdRow}>
              <Pressable
                onPress={() => setVoipMicMode('open_mic')}
                style={[
                  styles.thresholdChip,
                  voipMicMode === 'open_mic' && styles.thresholdChipSelected,
                ]}
                accessibilityRole="button"
              >
                <Text
                  style={[
                    styles.thresholdChipText,
                    voipMicMode === 'open_mic' && styles.thresholdChipTextSelected,
                  ]}
                  allowFontScaling
                  maxFontSizeMultiplier={1.2}
                >
                  Open Mic (DTX)
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setVoipMicMode('ptt')}
                style={[
                  styles.thresholdChip,
                  voipMicMode === 'ptt' && styles.thresholdChipSelected,
                ]}
                accessibilityRole="button"
              >
                <Text
                  style={[
                    styles.thresholdChipText,
                    voipMicMode === 'ptt' && styles.thresholdChipTextSelected,
                  ]}
                  allowFontScaling
                  maxFontSizeMultiplier={1.2}
                >
                  Push-to-Talk
                </Text>
              </Pressable>
            </View>
          </View>

          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText} allowFontScaling maxFontSizeMultiplier={1.25}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          <View style={styles.footerActions}>
            <Pressable
              onPress={() => void handleSubmit()}
              disabled={submitting}
              style={({ pressed }) => [
                styles.primaryCta,
                submitting && styles.disabledBtn,
                pressed && !submitting && styles.pressed,
              ]}
              accessibilityRole="button"
            >
              {submitting ? (
                <ActivityIndicator size="small" color={THEME.background} />
              ) : (
                <Text style={styles.primaryCtaText} allowFontScaling maxFontSizeMultiplier={1.2}>
                  {mode === 'create' ? 'Generate PIN & Enter Ride' : 'Join Pack & Ride'}
                </Text>
              )}
            </Pressable>

            <Pressable
              onPress={handleRideSolo}
              style={({ pressed }) => [styles.soloButton, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Compass size={20} color={THEME.textSecondary} />
              <Text style={styles.soloButtonText} allowFontScaling maxFontSizeMultiplier={1.2}>
                Solo Map Mode (No Pack Room)
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <DestinationSearchDrawer
        visible={searchVisible}
        biasCoordinate={null}
        currentDestination={destination}
        onSelectDestination={setDestination}
        onClearDestination={clearDestination}
        onClose={() => setSearchVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    padding: 20,
    gap: 20,
  },
  header: {
    gap: 4,
    paddingTop: 4,
  },
  eyebrow: {
    color: THEME.ok,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  title: {
    color: THEME.textPrimary,
    fontSize: 28,
    fontWeight: '800',
  },
  section: {
    gap: 8,
  },
  label: {
    color: THEME.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  textInput: {
    minHeight: 64,
    borderRadius: 16,
    backgroundColor: THEME.surface,
    borderWidth: 1.5,
    borderColor: THEME.border,
    paddingHorizontal: 16,
    color: THEME.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  pinInput: {
    fontSize: 28,
    letterSpacing: 10,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  modeTabs: {
    flexDirection: 'row',
    gap: 12,
  },
  modeTab: {
    flex: 1,
    minHeight: 64,
    borderRadius: 16,
    backgroundColor: THEME.surface,
    borderWidth: 1.5,
    borderColor: THEME.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  modeTabActive: {
    backgroundColor: THEME.ok,
    borderColor: THEME.ok,
  },
  modeTabText: {
    color: THEME.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  modeTabTextActive: {
    color: THEME.background,
  },
  destButton: {
    minHeight: 64,
    borderRadius: 16,
    backgroundColor: THEME.surface,
    borderWidth: 1.5,
    borderColor: THEME.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
  },
  destButtonText: {
    flex: 1,
    color: THEME.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  roleRow: {
    flexDirection: 'row',
    gap: 12,
  },
  roleCard: {
    flex: 1,
    minHeight: 96,
    borderRadius: 16,
    backgroundColor: THEME.surface,
    borderWidth: 1.5,
    borderColor: THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    gap: 3,
  },
  roleCardSelected: {
    borderColor: THEME.ok,
    backgroundColor: THEME.surfaceElevated,
  },
  roleLetter: {
    color: THEME.textSecondary,
    fontSize: 22,
    fontWeight: '900',
  },
  roleLetterSelected: {
    color: THEME.ok,
  },
  roleTitle: {
    color: THEME.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  roleHint: {
    color: THEME.textSecondary,
    fontSize: 11,
    textAlign: 'center',
  },
  thresholdRow: {
    flexDirection: 'row',
    gap: 12,
  },
  thresholdChip: {
    flex: 1,
    minHeight: 64,
    borderRadius: 16,
    backgroundColor: THEME.surface,
    borderWidth: 1.5,
    borderColor: THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thresholdChipSelected: {
    borderColor: THEME.ok,
    backgroundColor: THEME.surfaceElevated,
  },
  thresholdChipText: {
    color: THEME.textPrimary,
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  thresholdChipTextSelected: {
    color: THEME.ok,
  },
  errorBanner: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 59, 48, 0.14)',
    borderWidth: 1.5,
    borderColor: THEME.alert,
  },
  errorText: {
    color: THEME.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  footerActions: {
    gap: 12,
    marginTop: 'auto',
    paddingTop: 8,
  },
  primaryCta: {
    minHeight: 68,
    borderRadius: 16,
    backgroundColor: THEME.ok,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primaryCtaText: {
    color: THEME.background,
    fontSize: 18,
    fontWeight: '800',
  },
  soloButton: {
    minHeight: 64,
    borderRadius: 16,
    backgroundColor: THEME.surface,
    borderWidth: 1.5,
    borderColor: THEME.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  soloButtonText: {
    color: THEME.textSecondary,
    fontSize: 15,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.7,
  },
  pressed: {
    opacity: 0.82,
  },
});
