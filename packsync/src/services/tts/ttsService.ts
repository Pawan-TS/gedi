import * as Speech from 'expo-speech';

import { TtsAnnouncementService } from '@/services/tts/ttsQueue';

type DuckingListener = (ducked: boolean) => void;

let duckingListener: DuckingListener | null = null;

export function setTtsDuckingListener(listener: DuckingListener | null): void {
  duckingListener = listener;
}

export const ttsService = new TtsAnnouncementService({
  speak: (text, options) => {
    Speech.speak(text, {
      ...(options.language !== undefined ? { language: options.language } : {}),
      ...(options.rate !== undefined ? { rate: options.rate } : {}),
      ...(options.pitch !== undefined ? { pitch: options.pitch } : {}),
      ...(options.useApplicationAudioSession !== undefined
        ? { useApplicationAudioSession: options.useApplicationAudioSession }
        : {}),
      ...(options.onStart !== undefined ? { onStart: options.onStart } : {}),
      ...(options.onDone !== undefined ? { onDone: options.onDone } : {}),
      ...(options.onStopped !== undefined ? { onStopped: options.onStopped } : {}),
      ...(options.onError !== undefined ? { onError: () => options.onError?.() } : {}),
    });
  },
  stop: () => Speech.stop(),
  now: () => Date.now(),
  onSpeechActiveChange: (isActive) => {
    duckingListener?.(isActive);
  },
});
