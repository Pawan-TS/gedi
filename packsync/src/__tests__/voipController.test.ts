import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { VOIP_CONFIG } from '@/config/constants';
import {
  computeReconnectDelayMs,
  computeShouldPublishMic,
  computeTargetRemoteVolume,
  deriveAudioRouteLabel,
} from '@/services/voip/voipController';

describe('computeShouldPublishMic', () => {
  it('publishes in open_mic mode when connected, unmuted, and mic permitted', () => {
    assert.equal(
      computeShouldPublishMic({
        connectionState: 'connected',
        micMode: 'open_mic',
        isMuted: false,
        isPttPressed: false,
        micPermissionDenied: false,
      }),
      true,
    );
  });

  it('requires active PTT hold in ptt mode and stays silent when released', () => {
    assert.equal(
      computeShouldPublishMic({
        connectionState: 'connected',
        micMode: 'ptt',
        isMuted: false,
        isPttPressed: false,
        micPermissionDenied: false,
      }),
      false,
    );

    assert.equal(
      computeShouldPublishMic({
        connectionState: 'connected',
        micMode: 'ptt',
        isMuted: false,
        isPttPressed: true,
        micPermissionDenied: false,
      }),
      true,
    );
  });

  it('never publishes when muted, mic permission denied, or disconnected/reconnecting', () => {
    assert.equal(
      computeShouldPublishMic({
        connectionState: 'connected',
        micMode: 'open_mic',
        isMuted: true,
        isPttPressed: true,
        micPermissionDenied: false,
      }),
      false,
    );
    assert.equal(
      computeShouldPublishMic({
        connectionState: 'connected',
        micMode: 'open_mic',
        isMuted: false,
        isPttPressed: true,
        micPermissionDenied: true,
      }),
      false,
    );
    assert.equal(
      computeShouldPublishMic({
        connectionState: 'reconnecting',
        micMode: 'open_mic',
        isMuted: false,
        isPttPressed: false,
        micPermissionDenied: false,
      }),
      false,
    );
  });
});

describe('computeTargetRemoteVolume & reconnect backoff', () => {
  it('ducks remote VoIP audio during active TTS alerts and restores to full volume', () => {
    assert.equal(computeTargetRemoteVolume(true), VOIP_CONFIG.duckedRemoteVolume);
    assert.equal(computeTargetRemoteVolume(false), VOIP_CONFIG.normalRemoteVolume);
  });

  it('caps exponential reconnect backoff to avoid draining battery in dead zones', () => {
    assert.equal(computeReconnectDelayMs(0, 1000, 20_000), 1000);
    assert.equal(computeReconnectDelayMs(1, 1000, 20_000), 2000);
    assert.equal(computeReconnectDelayMs(3, 1000, 20_000), 8000);
    assert.equal(computeReconnectDelayMs(10, 1000, 20_000), 20_000);
  });

  it('prefers Bluetooth route label when Bluetooth output is available', () => {
    assert.equal(deriveAudioRouteLabel(['speaker', 'bluetooth', 'earpiece']), 'BT');
    assert.equal(deriveAudioRouteLabel(['headset', 'speaker']), 'WIRED');
    assert.equal(deriveAudioRouteLabel(['force_speaker']), 'SPK');
    assert.equal(deriveAudioRouteLabel([]), 'AUDIO');
  });
});
