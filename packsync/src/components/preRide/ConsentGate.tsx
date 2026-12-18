import { ShieldCheck, MapPin, BatteryCharging } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { THEME } from '@/config/constants';

interface ConsentGateProps {
  onAccept: () => void;
}

export function ConsentGate({ onAccept }: ConsentGateProps) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.brandTag} allowFontScaling maxFontSizeMultiplier={1.25}>
            PACKSYNC RIDE SAFETY
          </Text>
          <Text style={styles.title} allowFontScaling maxFontSizeMultiplier={1.25}>
            Location Access Before You Ride
          </Text>
          <Text style={styles.subtitle} allowFontScaling maxFontSizeMultiplier={1.3}>
            PackSync uses a single battery-tuned GPS pipeline to keep your ride map, speed, and
            future pack tracking reliable over long highway and ghat stretches.
          </Text>
        </View>

        <View style={styles.cards}>
          <View style={styles.infoCard}>
            <MapPin size={24} color={THEME.ok} strokeWidth={2.2} />
            <View style={styles.cardBody}>
              <Text style={styles.cardTitle} allowFontScaling maxFontSizeMultiplier={1.25}>
                Background Location (&ldquo;Always&rdquo;)
              </Text>
              <Text style={styles.cardText} allowFontScaling maxFontSizeMultiplier={1.3}>
                Keeps GPS tracking alive when your phone is locked in a handlebar mount. If you pick
                &ldquo;While Using App&rdquo;, PackSync still runs cleanly in foreground-only mode.
              </Text>
            </View>
          </View>

          <View style={styles.infoCard}>
            <BatteryCharging size={24} color={THEME.ok} strokeWidth={2.2} />
            <View style={styles.cardBody}>
              <Text style={styles.cardTitle} allowFontScaling maxFontSizeMultiplier={1.25}>
                Adaptive Battery Cadence
              </Text>
              <Text style={styles.cardText} allowFontScaling maxFontSizeMultiplier={1.3}>
                Polls every 3s while riding above 15 km/h and drops to 15s when stopped at tea or
                fuel halts.
              </Text>
            </View>
          </View>

          <View style={styles.infoCard}>
            <ShieldCheck size={24} color={THEME.ok} strokeWidth={2.2} />
            <View style={styles.cardBody}>
              <Text style={styles.cardTitle} allowFontScaling maxFontSizeMultiplier={1.25}>
                Private by Default
              </Text>
              <Text style={styles.cardText} allowFontScaling maxFontSizeMultiplier={1.3}>
                Coordinates are never logged to analytics. Tracking stops automatically when you
                leave Ride Mode.
              </Text>
            </View>
          </View>
        </View>

        <Pressable
          onPress={onAccept}
          style={({ pressed }) => [styles.ctaButton, pressed && styles.ctaPressed]}
          accessibilityRole="button"
          accessibilityLabel="Agree and enter Ride Mode"
        >
          <Text style={styles.ctaText} allowFontScaling maxFontSizeMultiplier={1.25}>
            Continue to Ride Mode
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    padding: 20,
    gap: 24,
  },
  header: {
    gap: 10,
    paddingTop: 12,
  },
  brandTag: {
    color: THEME.ok,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  title: {
    color: THEME.textPrimary,
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 36,
  },
  subtitle: {
    color: THEME.textSecondary,
    fontSize: 16,
    lineHeight: 23,
  },
  cards: {
    gap: 14,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    backgroundColor: THEME.surface,
    borderWidth: 1.5,
    borderColor: THEME.border,
    borderRadius: 16,
    padding: 16,
  },
  cardBody: {
    flex: 1,
    gap: 4,
  },
  cardTitle: {
    color: THEME.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  cardText: {
    color: THEME.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  ctaButton: {
    minHeight: 68,
    borderRadius: 16,
    backgroundColor: THEME.ok,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  ctaPressed: {
    opacity: 0.85,
  },
  ctaText: {
    color: THEME.background,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
