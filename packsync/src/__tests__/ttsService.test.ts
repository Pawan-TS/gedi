import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TtsAnnouncementService } from '@/services/tts/ttsQueue';

describe('TtsAnnouncementService', () => {
  it('debounces repeated announcements for the same key and plays high-priority first', () => {
    let clock = 10_000;
    const spoken: string[] = [];
    const callbacks: (() => void)[] = [];

    const tts = new TtsAnnouncementService({
      now: () => clock,
      stop: () => {},
      speak: (text, opts) => {
        spoken.push(text);
        callbacks.push(() => {
          const done = opts.onDone as (() => void) | undefined;
          done?.();
        });
      },
    });

    assert.equal(
      tts.enqueue({
        dedupeKey: 'ghost-drop:u1',
        text: 'Rider Vikram dropped connection',
        priority: 'normal',
      }),
      true,
    );

    // Immediate duplicate within 25s debounce window is suppressed
    clock += 2_000;
    assert.equal(
      tts.enqueue({
        dedupeKey: 'ghost-drop:u1',
        text: 'Rider Vikram dropped connection',
        priority: 'normal',
      }),
      false,
    );

    // Queue normal and high-priority items while first is speaking
    tts.enqueue({
      dedupeKey: 'ghost-drop:u2',
      text: 'Rider Arjun dropped connection',
      priority: 'normal',
    });
    tts.enqueue({
      dedupeKey: 'hold-up:s1',
      text: 'Hold up from Sweep',
      priority: 'high',
    });

    // Finish first utterance -> high priority runs before normal u2
    callbacks.shift()?.();
    assert.deepEqual(spoken, ['Rider Vikram dropped connection', 'Hold up from Sweep']);

    callbacks.shift()?.();
    assert.deepEqual(spoken, [
      'Rider Vikram dropped connection',
      'Hold up from Sweep',
      'Rider Arjun dropped connection',
    ]);
  });

  it('activates audio ducking before speech and restores only after queued alerts finish', () => {
    let clock = 50_000;
    const duckStates: boolean[] = [];
    const callbacks: (() => void)[] = [];

    const tts = new TtsAnnouncementService({
      now: () => clock,
      stop: () => {},
      onSpeechActiveChange: (isActive) => {
        duckStates.push(isActive);
      },
      speak: (_text, opts) => {
        callbacks.push(() => {
          const done = opts.onDone as (() => void) | undefined;
          done?.();
        });
      },
    });

    tts.enqueue({ dedupeKey: 'hold-up:sweep', text: 'Hold up from Sweep', priority: 'high' });
    tts.enqueue({ dedupeKey: 'spread:r1', text: 'Pack spread exceeded', priority: 'high' });

    // Only one transition to true while both queued utterances play back-to-back
    assert.deepEqual(duckStates, [true]);

    callbacks.shift()?.();
    assert.deepEqual(duckStates, [true]);

    callbacks.shift()?.();
    assert.deepEqual(duckStates, [true, false]);
  });
});
