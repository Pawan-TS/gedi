import * as Haptics from 'expo-haptics';
import { OctagonAlert } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { SPREAD_CONFIG, THEME } from '@/config/constants';

interface HoldUpButtonProps {
  onTriggerHoldUp: () => Promise<boolean>;
  holdDurationMs?: number;
  cooldownMs?: number;
}

type FeedbackState = 'idle' | 'holding' | 'sending' | 'sent' | 'failed';

export function HoldUpButton({
  onTriggerHoldUp,
  holdDurationMs = SPREAD_CONFIG.holdUpHoldDurationMs,
  cooldownMs = SPREAD_CONFIG.holdUpSendCooldownMs,
}: HoldUpButtonProps) {
  const [feedback, setFeedback] = useState<FeedbackState>('idle');
  const [buttonWidth, setButtonWidth] = useState<number>(300);
  const [reduceMotion, setReduceMotion] = useState<boolean>(false);
  const [progressAnim] = useState(() => new Animated.Value(0));

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cooldownUntilRef = useRef<number>(0);
  const completedHoldRef = useRef<boolean>(false);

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
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
      }
      if (cooldownTimerRef.current) {
        clearTimeout(cooldownTimerRef.current);
      }
      progressAnim.stopAnimation();
    };
  }, [progressAnim]);

  const resetProgressVisual = () => {
    progressAnim.stopAnimation();
    progressAnim.setValue(0);
  };

  const fireHoldUp = async () => {
    setFeedback('sending');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});

    const ok = await onTriggerHoldUp();
    cooldownUntilRef.current = Date.now() + cooldownMs;
    setFeedback(ok ? 'sent' : 'failed');

    if (cooldownTimerRef.current) {
      clearTimeout(cooldownTimerRef.current);
    }
    cooldownTimerRef.current = setTimeout(
      () => {
        setFeedback('idle');
      },
      ok ? cooldownMs : 3_000,
    );
  };

  const handlePressIn = () => {
    if (feedback === 'sending' || Date.now() < cooldownUntilRef.current) {
      return;
    }

    completedHoldRef.current = false;
    setFeedback('holding');
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

    if (reduceMotion) {
      progressAnim.setValue(1);
    } else {
      progressAnim.setValue(0);
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: holdDurationMs,
        easing: Easing.linear,
        useNativeDriver: true,
      }).start();
    }

    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
    }
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      completedHoldRef.current = true;
      resetProgressVisual();
      void fireHoldUp();
    }, holdDurationMs);
  };

  const handlePressOut = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (!completedHoldRef.current) {
      resetProgressVisual();
      setFeedback((prev) => (prev === 'holding' ? 'idle' : prev));
    }
  };

  const fillTranslateX = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-buttonWidth, 0],
  });

  let title = 'HOLD UP';
  let subtitle = 'PRESS & HOLD 0.5s TO SIGNAL PACK';
  let borderColor: string = THEME.alert;

  if (feedback === 'holding') {
    title = 'KEEP HOLDING...';
    subtitle = 'SIGNALING PACK';
  } else if (feedback === 'sending') {
    title = 'SENDING ALERT...';
    subtitle = 'BROADCASTING TO LEAD & PACK';
  } else if (feedback === 'sent') {
    title = 'HOLD UP SENT';
    subtitle = 'LEAD & PACK ALERTED';
    borderColor = THEME.warning;
  } else if (feedback === 'failed') {
    title = 'OFFLINE · RETRY';
    subtitle = 'NO SIGNAL FOR BROADCAST';
    borderColor = THEME.warning;
  }

  return (
    <Pressable
      onLayout={(event) => {
        const w = event.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - buttonWidth) > 1) {
          setButtonWidth(w);
        }
      }}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={feedback === 'sending'}
      accessibilityRole="button"
      accessibilityLabel="Hold up pack alert. Press and hold for half a second to alert Lead and pack."
      style={[
        styles.button,
        { borderColor },
        feedback === 'sent' && styles.sentBackground,
        feedback === 'holding' && reduceMotion && styles.holdingStaticBackground,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.fillOverlay,
          {
            transform: [{ translateX: fillTranslateX }],
          },
        ]}
      />

      <View style={styles.contentRow} pointerEvents="none">
        <OctagonAlert
          size={34}
          color={feedback === 'sent' ? THEME.background : THEME.alert}
          strokeWidth={2.6}
        />
        <View style={styles.textGroup}>
          <Text
            style={[styles.title, feedback === 'sent' && styles.titleInverted]}
            allowFontScaling
            maxFontSizeMultiplier={1.2}
          >
            {title}
          </Text>
          <Text
            style={[styles.subtitle, feedback === 'sent' && styles.subtitleInverted]}
            allowFontScaling
            maxFontSizeMultiplier={1.15}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 96,
    borderRadius: 20,
    backgroundColor: 'rgba(18, 8, 8, 0.94)',
    borderWidth: 2.5,
    borderColor: THEME.alert,
    overflow: 'hidden',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  sentBackground: {
    backgroundColor: THEME.warning,
  },
  holdingStaticBackground: {
    backgroundColor: THEME.alert,
  },
  fillOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: THEME.alert,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  textGroup: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: THEME.textPrimary,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  titleInverted: {
    color: THEME.background,
  },
  subtitle: {
    color: THEME.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  subtitleInverted: {
    color: THEME.background,
  },
});
