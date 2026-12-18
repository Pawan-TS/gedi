import { AlertTriangle, Check } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { THEME } from '@/config/constants';
import { formatDistanceCompact } from '@/services/geo/haversine';
import type { HoldUpAlertBanner } from '@/store/alertStore';

interface AlertOverlayProps {
  holdUpAlert: HoldUpAlertBanner | null;
  spreadAlertVisible: boolean;
  spreadDistanceText: string;
  thresholdMeters: number;
  onAcknowledgeHoldUp: () => void;
  onAcknowledgeSpread: () => void;
}

export function AlertOverlay({
  holdUpAlert,
  spreadAlertVisible,
  spreadDistanceText,
  thresholdMeters,
  onAcknowledgeHoldUp,
  onAcknowledgeSpread,
}: AlertOverlayProps) {
  const [reduceMotion, setReduceMotion] = useState<boolean>(false);
  const [borderOpacity] = useState(() => new Animated.Value(1));

  const isVisible = Boolean(holdUpAlert || spreadAlertVisible);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) {
        setReduceMotion(enabled);
      }
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!isVisible || reduceMotion) {
      borderOpacity.stopAnimation();
      borderOpacity.setValue(1);
      return;
    }

    borderOpacity.setValue(1);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(borderOpacity, {
          toValue: 0.25,
          duration: 380,
          useNativeDriver: true,
        }),
        Animated.timing(borderOpacity, {
          toValue: 1,
          duration: 380,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();

    return () => {
      loop.stop();
    };
  }, [isVisible, reduceMotion, borderOpacity]);

  if (!isVisible) {
    return null;
  }

  const isHoldUp = Boolean(holdUpAlert);
  const title = isHoldUp
    ? holdUpAlert?.senderRole === 'sweep'
      ? 'HOLD UP FROM SWEEP'
      : `HOLD UP · ${holdUpAlert?.senderName.toUpperCase() ?? 'PACK'}`
    : `PACK SPREAD > ${formatDistanceCompact(thresholdMeters)}`;

  const subtitle = isHoldUp
    ? `${holdUpAlert?.senderName ?? 'Sweep'} signaled pack to slow or stop`
    : `Straight-line Lead-to-Sweep gap is ${spreadDistanceText}`;

  const handleAck = isHoldUp ? onAcknowledgeHoldUp : onAcknowledgeSpread;

  return (
    <View style={styles.rootOverlay} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        style={[
          styles.alertBorder,
          {
            opacity: reduceMotion ? 1 : borderOpacity,
          },
        ]}
      />

      <SafeAreaView style={styles.bannerHost} pointerEvents="box-none">
        <View style={styles.bannerCard}>
          <View style={styles.bannerLeft}>
            <AlertTriangle size={28} color={THEME.alert} strokeWidth={2.6} />
            <View style={styles.bannerTextGroup}>
              <Text style={styles.bannerTitle} allowFontScaling maxFontSizeMultiplier={1.2}>
                {title}
              </Text>
              <Text style={styles.bannerSubtitle} allowFontScaling maxFontSizeMultiplier={1.2}>
                {subtitle}
              </Text>
            </View>
          </View>

          <Pressable
            onPress={handleAck}
            style={({ pressed }) => [styles.ackButton, pressed && styles.ackPressed]}
            accessibilityRole="button"
            accessibilityLabel="Acknowledge alert"
          >
            <Check size={22} color={THEME.background} strokeWidth={3} />
            <Text style={styles.ackText} allowFontScaling maxFontSizeMultiplier={1.15}>
              ACK
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  rootOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
  },
  alertBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 8,
    borderColor: THEME.alert,
  },
  bannerHost: {
    paddingHorizontal: 16,
    paddingTop: 112,
  },
  bannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: 'rgba(18, 4, 4, 0.96)',
    borderWidth: 2.5,
    borderColor: THEME.alert,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bannerTextGroup: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    color: THEME.alert,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  bannerSubtitle: {
    color: THEME.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  ackButton: {
    minWidth: 72,
    minHeight: 64,
    borderRadius: 14,
    backgroundColor: THEME.alert,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    gap: 2,
  },
  ackPressed: {
    opacity: 0.82,
  },
  ackText: {
    color: THEME.background,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
});
