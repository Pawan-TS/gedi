import { Mic, MicOff, Radio, Volume2 } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { THEME } from '@/config/constants';
import type { VoipStateSnapshot } from '@/services/voip/voipController';
import type { VoipMicMode } from '@/store/settingsStore';

interface VoipControlsProps {
  voipState: VoipStateSnapshot;
  micMode: VoipMicMode;
  onToggleMute: () => void;
  onToggleMicMode: () => void;
  onPttPressIn: () => void;
  onPttPressOut: () => void;
}

export function VoipControls({
  voipState,
  micMode,
  onToggleMute,
  onToggleMicMode,
  onPttPressIn,
  onPttPressOut,
}: VoipControlsProps) {
  const isConnected = voipState.connectionState === 'connected';
  const activeSpeakerText =
    voipState.activeSpeakerNames.length > 0
      ? `TALKING: ${voipState.activeSpeakerNames.join(', ')}`
      : voipState.isDuckedByTts
        ? 'VOICE DUCKED FOR ALERT'
        : voipState.statusDetail;

  return (
    <View style={styles.container} pointerEvents="box-none">
      {activeSpeakerText ? (
        <View style={styles.speakerBanner} pointerEvents="none">
          <Volume2
            size={16}
            color={voipState.activeSpeakerNames.length > 0 ? THEME.ok : THEME.warning}
            strokeWidth={2.5}
          />
          <Text
            style={[
              styles.speakerText,
              {
                color: voipState.activeSpeakerNames.length > 0 ? THEME.ok : THEME.warning,
              },
            ]}
            numberOfLines={1}
            allowFontScaling
            maxFontSizeMultiplier={1.2}
          >
            {activeSpeakerText}
          </Text>
        </View>
      ) : null}

      <View style={styles.controlsRow} pointerEvents="box-none">
        {micMode === 'ptt' ? (
          <Pressable
            onPressIn={onPttPressIn}
            onPressOut={onPttPressOut}
            style={({ pressed }) => [
              styles.pttButton,
              (pressed || voipState.isPttPressed) && styles.pttButtonActive,
              !isConnected && styles.controlMutedBorder,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Push to talk. Press and hold to speak to pack."
          >
            <Mic
              size={28}
              color={voipState.isPttPressed ? THEME.background : THEME.ok}
              strokeWidth={2.6}
            />
            <Text
              style={[
                styles.pttLabel,
                voipState.isPttPressed && styles.pttLabelActive,
                !isConnected && styles.mutedText,
              ]}
              allowFontScaling
              maxFontSizeMultiplier={1.15}
            >
              {voipState.isPttPressed ? 'TRANSMITTING' : 'HOLD TO TALK'}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={onToggleMute}
            style={({ pressed }) => [
              styles.voipButton,
              voipState.isMuted ? styles.mutedButton : styles.liveMicButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={voipState.isMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {voipState.isMuted ? (
              <MicOff size={26} color={THEME.alert} strokeWidth={2.5} />
            ) : (
              <Mic
                size={26}
                color={voipState.isLocalSpeaking ? THEME.background : THEME.ok}
                strokeWidth={2.5}
              />
            )}
            <Text
              style={[
                styles.buttonLabel,
                voipState.isMuted && { color: THEME.alert },
                !voipState.isMuted && voipState.isLocalSpeaking && { color: THEME.background },
              ]}
              allowFontScaling
              maxFontSizeMultiplier={1.15}
            >
              {voipState.isMuted ? 'MUTED' : 'MIC ON'}
            </Text>
          </Pressable>
        )}

        <Pressable
          onPress={onToggleMicMode}
          style={({ pressed }) => [
            styles.voipButton,
            styles.modeButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            micMode === 'open_mic' ? 'Switch to Push to Talk mode' : 'Switch to Open Mic DTX mode'
          }
        >
          <Radio
            size={24}
            color={micMode === 'ptt' ? THEME.warning : THEME.ok}
            strokeWidth={2.4}
          />
          <Text
            style={[
              styles.buttonLabel,
              { color: micMode === 'ptt' ? THEME.warning : THEME.ok },
            ]}
            allowFontScaling
            maxFontSizeMultiplier={1.15}
          >
            {micMode === 'open_mic' ? 'DTX' : 'PTT'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  speakerBanner: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(12, 12, 14, 0.92)',
    borderWidth: 1.5,
    borderColor: THEME.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  speakerText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pttButton: {
    flex: 1,
    minHeight: 74,
    borderRadius: 18,
    backgroundColor: 'rgba(12, 12, 14, 0.94)',
    borderWidth: 2,
    borderColor: THEME.ok,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    gap: 10,
  },
  pttButtonActive: {
    backgroundColor: THEME.ok,
    borderColor: THEME.ok,
  },
  pttLabel: {
    color: THEME.ok,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  pttLabelActive: {
    color: THEME.background,
  },
  voipButton: {
    minWidth: 74,
    minHeight: 72,
    borderRadius: 18,
    backgroundColor: 'rgba(12, 12, 14, 0.94)',
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 3,
  },
  liveMicButton: {
    borderColor: THEME.ok,
  },
  mutedButton: {
    borderColor: THEME.alert,
  },
  modeButton: {
    borderColor: THEME.border,
  },
  controlMutedBorder: {
    borderColor: THEME.ghost,
  },
  buttonLabel: {
    color: THEME.ok,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  mutedText: {
    color: THEME.ghost,
  },
  pressed: {
    opacity: 0.82,
  },
});
