import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  acknowledgeSpreadAlert,
  computePackSpread,
  createInitialSpreadAlertState,
  evaluateSpreadAlert,
} from '@/services/spread/packSpread';
import type { LocationSample } from '@/types/location';
import type { PackRiderState } from '@/types/ride';

function makeSample(lat: number, lng: number): LocationSample {
  return {
    latitude: lat,
    longitude: lng,
    altitude: null,
    accuracy: 5,
    heading: 0,
    speedMps: 15,
    speedKmh: 54,
    timestampMs: 1_000,
  };
}

function makeSweepRider(overrides: Partial<PackRiderState> = {}): PackRiderState {
  return {
    userId: 'sweep-1',
    displayName: 'Rohan',
    role: 'sweep',
    lat: 12.9716,
    lng: 77.5946,
    heading: 0,
    speedKmh: 54,
    accuracy: 8,
    sentAt: 1_000,
    receivedAtMs: 1_000,
    isGhost: false,
    ghostSinceMs: null,
    ...overrides,
  };
}

describe('computePackSpread', () => {
  it('returns no_sweep when sweep has not joined or reported position', () => {
    const res = computePackSpread({
      selfUserId: 'lead-1',
      selfRole: 'lead',
      selfDisplayName: 'Aarav',
      selfSample: makeSample(12.9716, 77.5946),
      selfGpsLocked: true,
      riders: [],
      nowMs: 5_000,
    });

    assert.equal(res.status, 'no_sweep');
    assert.equal(res.distanceMeters, null);
    assert.equal(res.formattedDistance, '--');
    assert.equal(res.isLastKnown, false);
  });

  it('computes live straight-line haversine spread between Lead and Sweep', () => {
    // ~0.01 deg latitude = ~1,111 meters
    const res = computePackSpread({
      selfUserId: 'lead-1',
      selfRole: 'lead',
      selfDisplayName: 'Aarav',
      selfSample: makeSample(12.9816, 77.5946),
      selfGpsLocked: true,
      riders: [makeSweepRider({ lat: 12.9716, lng: 77.5946 })],
      nowMs: 5_000,
    });

    assert.equal(res.status, 'live');
    assert.equal(res.isLastKnown, false);
    assert.ok(res.distanceMeters !== null);
    assert.ok(res.distanceMeters > 1090 && res.distanceMeters < 1130);
    assert.equal(res.formattedDistance, '1.1 km');
  });

  it('marks spread as last_known when Sweep is in Ghost Mode', () => {
    const res = computePackSpread({
      selfUserId: 'lead-1',
      selfRole: 'lead',
      selfDisplayName: 'Aarav',
      selfSample: makeSample(12.9816, 77.5946),
      selfGpsLocked: true,
      riders: [makeSweepRider({ lat: 12.9716, lng: 77.5946, isGhost: true, ghostSinceMs: 4_000 })],
      nowMs: 25_000,
    });

    assert.equal(res.status, 'last_known');
    assert.equal(res.isLastKnown, true);
    assert.equal(res.sweepIsGhost, true);
    assert.ok(res.distanceMeters !== null);
  });
});

describe('evaluateSpreadAlert', () => {
  const makeSpread = (distanceMeters: number, status: 'live' | 'last_known' = 'live') => ({
    status,
    distanceMeters,
    formattedDistance: `${Math.round(distanceMeters)} m`,
    isLastKnown: status === 'last_known',
    leadIsGhost: false,
    sweepIsGhost: status === 'last_known',
    leadName: 'Aarav',
    sweepName: 'Rohan',
    computedAtMs: 0,
  });

  it('requires consecutive samples to enter breach and uses hysteresis to clear', () => {
    let alert = createInitialSpreadAlertState();

    // Sample 1 >= 1000m -> streak 1, no alert yet
    const s1 = evaluateSpreadAlert(alert, makeSpread(1050), {
      thresholdMeters: 1000,
      nowMs: 10_000,
    });
    alert = s1.state;
    assert.equal(alert.isExceeded, false);
    assert.equal(s1.shouldAnnounceTts, false);

    // Sample 2 >= 1000m -> enters exceeded + triggers TTS + shows banner
    const s2 = evaluateSpreadAlert(alert, makeSpread(1100), {
      thresholdMeters: 1000,
      nowMs: 13_000,
    });
    alert = s2.state;
    assert.equal(alert.isExceeded, true);
    assert.equal(alert.activeBannerVisible, true);
    assert.equal(s2.shouldAnnounceTts, true);

    // Drops to 900m (above 850m hysteresis clear threshold) -> stays exceeded
    const s3 = evaluateSpreadAlert(alert, makeSpread(900), {
      thresholdMeters: 1000,
      nowMs: 20_000,
    });
    alert = s3.state;
    assert.equal(alert.isExceeded, true);
    assert.equal(s3.shouldAnnounceTts, false);

    // Drops to 800m (<= 850m) -> clears breach cleanly
    const s4 = evaluateSpreadAlert(alert, makeSpread(800), {
      thresholdMeters: 1000,
      nowMs: 25_000,
    });
    alert = s4.state;
    assert.equal(alert.isExceeded, false);
    assert.equal(alert.activeBannerVisible, false);
  });

  it('never triggers live spread alerts on Ghost last_known readings', () => {
    let alert = createInitialSpreadAlertState();

    const s1 = evaluateSpreadAlert(alert, makeSpread(1300, 'live'), {
      thresholdMeters: 1000,
      nowMs: 10_000,
    });
    alert = s1.state;
    assert.equal(alert.exceedStreak, 1);

    // Sweep turns Ghost -> must NOT advance streak or fire alert
    const ghostStep = evaluateSpreadAlert(alert, makeSpread(1500, 'last_known'), {
      thresholdMeters: 1000,
      nowMs: 20_000,
    });
    alert = ghostStep.state;
    assert.equal(alert.isExceeded, false);
    assert.equal(alert.exceedStreak, 0);
    assert.equal(ghostStep.shouldAnnounceTts, false);
  });

  it('suppresses repeated TTS & banner after ACK until pack regroups below hysteresis threshold', () => {
    let alert = createInitialSpreadAlertState();

    alert = evaluateSpreadAlert(alert, makeSpread(1100), {
      thresholdMeters: 1000,
      nowMs: 10_000,
    }).state;
    const triggered = evaluateSpreadAlert(alert, makeSpread(1150), {
      thresholdMeters: 1000,
      nowMs: 13_000,
    });
    alert = triggered.state;
    assert.equal(triggered.shouldAnnounceTts, true);
    assert.equal(alert.activeBannerVisible, true);

    // User taps ACK
    alert = acknowledgeSpreadAlert(alert);
    assert.equal(alert.acknowledgedForCurrentBreach, true);
    assert.equal(alert.activeBannerVisible, false);

    // 60s later (past 45s cooldown) while still >1000m -> remains suppressed because ACKed
    const stillExceededAfterCooldown = evaluateSpreadAlert(alert, makeSpread(1200), {
      thresholdMeters: 1000,
      nowMs: 73_000,
    });
    alert = stillExceededAfterCooldown.state;
    assert.equal(stillExceededAfterCooldown.shouldAnnounceTts, false);
    assert.equal(alert.activeBannerVisible, false);

    // Pack regroups to 750m -> resets breach & ACK
    alert = evaluateSpreadAlert(alert, makeSpread(750), {
      thresholdMeters: 1000,
      nowMs: 80_000,
    }).state;
    assert.equal(alert.isExceeded, false);
    assert.equal(alert.acknowledgedForCurrentBreach, false);

    // Spreads out again -> can alert anew
    alert = evaluateSpreadAlert(alert, makeSpread(1100), {
      thresholdMeters: 1000,
      nowMs: 90_000,
    }).state;
    const reTriggered = evaluateSpreadAlert(alert, makeSpread(1200), {
      thresholdMeters: 1000,
      nowMs: 93_000,
    });
    assert.equal(reTriggered.state.isExceeded, true);
    assert.equal(reTriggered.state.activeBannerVisible, true);
    assert.equal(reTriggered.shouldAnnounceTts, true);
  });
});
