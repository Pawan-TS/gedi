import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createInitialAdaptivePollingState,
  DEFAULT_POLLING_THRESHOLDS,
  mpsToKmh,
  stepAdaptivePollingState,
} from '@/services/location/adaptivePolling';

describe('mpsToKmh', () => {
  it('converts m/s to km/h and clamps invalid inputs to 0', () => {
    assert.equal(mpsToKmh(null), 0);
    assert.equal(mpsToKmh(undefined), 0);
    assert.equal(mpsToKmh(-1), 0);
    assert.equal(mpsToKmh(Number.NaN), 0);
    assert.ok(Math.abs(mpsToKmh(10) - 36) < 1e-9);
  });
});

describe('stepAdaptivePollingState', () => {
  it('requires consecutive moving samples (hysteresis) before switching to 3s cadence', () => {
    let state = createInitialAdaptivePollingState('stationary');
    assert.equal(state.mode, 'stationary');
    assert.equal(state.pollIntervalMs, DEFAULT_POLLING_THRESHOLDS.stationaryPollIntervalMs);

    // Sample 1 > 15 km/h -> held by hysteresis
    state = stepAdaptivePollingState(state, {
      speedKmh: 28,
      headingDeg: 90,
      accuracyM: 8,
      timestampMs: 1000,
    });
    assert.equal(state.mode, 'stationary');
    assert.equal(state.lastReason, 'hysteresis_hold');
    assert.equal(state.candidateStreak, 1);

    // Sample 2 > 15 km/h -> transitions to moving (3s)
    state = stepAdaptivePollingState(state, {
      speedKmh: 34,
      headingDeg: 92,
      accuracyM: 6,
      timestampMs: 4000,
    });
    assert.equal(state.mode, 'moving');
    assert.equal(state.pollIntervalMs, DEFAULT_POLLING_THRESHOLDS.movingPollIntervalMs);
    assert.equal(state.lastReason, 'speed');
    assert.equal(state.lastTransitionAtMs, 4000);
  });

  it('prevents flapping when a single stationary glitch occurs while riding', () => {
    let state = createInitialAdaptivePollingState('moving');

    // Single slow sample -> still moving
    state = stepAdaptivePollingState(state, {
      speedKmh: 5,
      headingDeg: 180,
      accuracyM: 10,
      timestampMs: 10_000,
    });
    assert.equal(state.mode, 'moving');
    assert.equal(state.candidateStreak, 1);

    // Back above 15 km/h -> resets stationary streak
    state = stepAdaptivePollingState(state, {
      speedKmh: 45,
      headingDeg: 180,
      accuracyM: 10,
      timestampMs: 13_000,
    });
    assert.equal(state.mode, 'moving');
    assert.equal(state.candidateStreak, 0);
  });

  it('switches to 15s stationary cadence only after sustained stationary samples', () => {
    let state = createInitialAdaptivePollingState('moving');

    for (let i = 1; i < DEFAULT_POLLING_THRESHOLDS.enterStationaryStreak; i += 1) {
      state = stepAdaptivePollingState(state, {
        speedKmh: 0,
        headingDeg: 40,
        accuracyM: 5,
        timestampMs: i * 3000,
      });
      assert.equal(state.mode, 'moving');
    }

    state = stepAdaptivePollingState(state, {
      speedKmh: 0,
      headingDeg: 40,
      accuracyM: 5,
      timestampMs: 12_000,
    });
    assert.equal(state.mode, 'stationary');
    assert.equal(state.pollIntervalMs, DEFAULT_POLLING_THRESHOLDS.stationaryPollIntervalMs);
    assert.equal(state.lastReason, 'stationary');
  });

  it('treats heading wrap-around across 360/0 correctly and triggers moving on sharp turns', () => {
    let state = createInitialAdaptivePollingState('stationary');

    // Seed initial heading at 355 deg while slow (5 km/h)
    state = stepAdaptivePollingState(state, {
      speedKmh: 5,
      headingDeg: 355,
      accuracyM: 5,
      timestampMs: 1000,
    });
    assert.equal(state.mode, 'stationary');

    // Turn 10 deg -> angular delta is 15 deg (below 20 deg threshold)
    state = stepAdaptivePollingState(state, {
      speedKmh: 8,
      headingDeg: 10,
      accuracyM: 5,
      timestampMs: 2000,
    });
    assert.equal(state.mode, 'stationary');

    // Sharp turn to 35 deg (25 deg change >= 20 deg) x 2 samples -> moving via heading
    state = stepAdaptivePollingState(state, {
      speedKmh: 8,
      headingDeg: 35,
      accuracyM: 5,
      timestampMs: 3000,
    });
    state = stepAdaptivePollingState(state, {
      speedKmh: 8,
      headingDeg: 60,
      accuracyM: 5,
      timestampMs: 6000,
    });
    assert.equal(state.mode, 'moving');
    assert.equal(state.lastReason, 'heading');
  });

  it('ignores coarse low-accuracy GPS fixes above maxAcceptedAccuracyM', () => {
    const initial = createInitialAdaptivePollingState('stationary');
    const next = stepAdaptivePollingState(initial, {
      speedKmh: 90,
      headingDeg: 100,
      accuracyM: 250,
      timestampMs: 5000,
    });
    assert.equal(next.mode, 'stationary');
    assert.equal(next.candidateStreak, 0);
    assert.equal(next.lastReason, 'hysteresis_hold');
  });
});
