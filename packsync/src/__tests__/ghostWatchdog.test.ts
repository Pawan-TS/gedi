import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { haversineDistanceMeters } from '@/services/geo/haversine';
import { evaluateGhostStates, projectGhostEndpoint } from '@/services/ghostWatchdog/ghostWatchdog';
import type { PackRiderState } from '@/types/ride';

function makeRider(overrides: Partial<PackRiderState> = {}): PackRiderState {
  return {
    userId: 'rider-1',
    displayName: 'Vikram',
    role: 'rider',
    lat: 12.9716,
    lng: 77.5946,
    heading: 0,
    speedKmh: 72, // 20 m/s
    accuracy: 8,
    sentAt: 1_000_000,
    receivedAtMs: 2_000_000,
    isGhost: false,
    ghostSinceMs: null,
    ...overrides,
  };
}

describe('evaluateGhostStates', () => {
  it('measures staleness strictly against receiver local clock (ignores skewed sender sentAt)', () => {
    // Sender sentAt is 1 hour in the past due to phone clock drift,
    // but receiver got it 5 seconds ago -> must NOT be Ghost.
    const rider = makeRider({
      sentAt: 1_000_000,
      receivedAtMs: 10_000_000,
    });

    const res = evaluateGhostStates({ [rider.userId]: rider }, 10_005_000);
    assert.equal(res.riders[rider.userId]?.isGhost, false);
    assert.equal(res.transitions.length, 0);
  });

  it('transitions to Ghost after >15s, emits once, and emits once on recovery', () => {
    const initial = {
      'rider-1': makeRider({ receivedAtMs: 10_000 }),
    };

    // At exactly 15s -> still live
    const at15s = evaluateGhostStates(initial, 25_000);
    assert.equal(at15s.riders['rider-1']?.isGhost, false);
    assert.equal(at15s.transitions.length, 0);

    // At 15.1s -> transitions to Ghost and fires 1 entered_ghost event
    const at15_1s = evaluateGhostStates(at15s.riders, 25_100);
    assert.equal(at15_1s.riders['rider-1']?.isGhost, true);
    assert.equal(at15_1s.transitions.length, 1);
    assert.equal(at15_1s.transitions[0]?.kind, 'entered_ghost');

    // Subsequent ticks while still stale -> zero duplicate transitions
    const at25s = evaluateGhostStates(at15_1s.riders, 35_000);
    assert.equal(at25s.riders['rider-1']?.isGhost, true);
    assert.equal(at25s.transitions.length, 0);

    // Fresh packet updates receivedAtMs -> recovers cleanly with 1 recovered event
    const withFreshFix = {
      'rider-1': {
        ...at25s.riders['rider-1']!,
        receivedAtMs: 36_000,
      },
    };
    const recovered = evaluateGhostStates(withFreshFix, 36_500);
    assert.equal(recovered.riders['rider-1']?.isGhost, false);
    assert.equal(recovered.transitions.length, 1);
    assert.equal(recovered.transitions[0]?.kind, 'recovered');
  });
});

describe('projectGhostEndpoint', () => {
  it('projects proportional distance along heading and caps at 60 seconds of travel', () => {
    // 72 km/h = 20 m/s -> 30s = 600m, 60s cap = 1200m
    const rider = makeRider({
      lat: 12.9716,
      lng: 77.5946,
      heading: 0, // Due North
      speedKmh: 72,
      receivedAtMs: 0,
    });

    const at30s = projectGhostEndpoint(rider, 30_000);
    assert.ok(at30s);
    const dist30 = haversineDistanceMeters({ latitude: rider.lat, longitude: rider.lng }, at30s);
    assert.ok(Math.abs(dist30 - 600) < 5, `expected ~600m, got ${dist30}`);
    assert.ok(at30s.latitude > rider.lat);

    // At 300s (5 minutes), distance must remain capped at 60s (1200m)
    const at300s = projectGhostEndpoint(rider, 300_000);
    assert.ok(at300s);
    const dist300 = haversineDistanceMeters({ latitude: rider.lat, longitude: rider.lng }, at300s);
    assert.ok(Math.abs(dist300 - 1200) < 10, `expected ~1200m cap, got ${dist300}`);
  });

  it('returns null when stationary or heading is missing', () => {
    assert.equal(projectGhostEndpoint(makeRider({ speedKmh: 1 }), 20_000), null);
    assert.equal(projectGhostEndpoint(makeRider({ heading: null }), 20_000), null);
  });
});
