import { TTS_CONFIG } from '@/config/constants';

export interface TtsSpeakOptions {
  language?: string;
  rate?: number;
  pitch?: number;
  useApplicationAudioSession?: boolean;
  onStart?: () => void;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: () => void;
}

export interface QueuedAnnouncement {
  dedupeKey: string;
  text: string;
  priority: 'high' | 'normal';
}

export interface TtsServiceDependencies {
  speak: (text: string, options: TtsSpeakOptions) => void;
  stop: () => Promise<void> | void;
  now: () => number;
  onSpeechActiveChange?: (isActive: boolean) => void;
}

export class TtsAnnouncementService {
  private readonly deps: TtsServiceDependencies;
  private readonly queue: QueuedAnnouncement[] = [];
  private readonly lastSpokenByKey = new Map<string, number>();
  private isSpeaking = false;
  private isSpeechSessionActive = false;

  constructor(deps: TtsServiceDependencies) {
    this.deps = deps;
  }

  enqueue(
    announcement: QueuedAnnouncement,
    debounceMs: number = TTS_CONFIG.ghostAlertDebounceMs,
  ): boolean {
    const nowMs = this.deps.now();
    const lastAt = this.lastSpokenByKey.get(announcement.dedupeKey);
    if (lastAt !== undefined && nowMs - lastAt < debounceMs) {
      return false;
    }

    const alreadyQueued = this.queue.some((item) => item.dedupeKey === announcement.dedupeKey);
    if (alreadyQueued) {
      return false;
    }

    this.lastSpokenByKey.set(announcement.dedupeKey, nowMs);

    if (announcement.priority === 'high') {
      this.queue.unshift(announcement);
    } else {
      this.queue.push(announcement);
    }

    this.pump();
    return true;
  }

  clear(): void {
    this.queue.length = 0;
    this.isSpeaking = false;
    this.setSpeechSessionActive(false);
    void this.deps.stop();
  }

  resetDebounces(): void {
    this.lastSpokenByKey.clear();
  }

  private setSpeechSessionActive(next: boolean): void {
    if (this.isSpeechSessionActive !== next) {
      this.isSpeechSessionActive = next;
      this.deps.onSpeechActiveChange?.(next);
    }
  }

  private pump(): void {
    if (this.isSpeaking) {
      return;
    }
    const next = this.queue.shift();
    if (!next) {
      this.setSpeechSessionActive(false);
      return;
    }

    this.isSpeaking = true;
    this.setSpeechSessionActive(true);

    let finished = false;
    const finish = () => {
      if (finished) {
        return;
      }
      finished = true;
      this.isSpeaking = false;
      this.pump();
    };

    try {
      this.deps.speak(next.text, {
        language: TTS_CONFIG.language,
        rate: TTS_CONFIG.rate,
        pitch: TTS_CONFIG.pitch,
        useApplicationAudioSession: false,
        onDone: finish,
        onStopped: finish,
        onError: finish,
      });
    } catch {
      finish();
    }
  }
}
