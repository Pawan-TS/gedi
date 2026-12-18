import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  validateAlertPayload,
  validateLeavePayload,
  validatePositionPayload,
  validateRideEndPayload,
} from '@/services/realtime/payloadValidator';

describe('validatePositionPayload', () => {
  it('accepts valid v1 position payload and normalizes heading', () => {
    const valid = validatePositionPayload({
      v: 1,
      userId: 'user-abc',
      role: 'lead',
      lat: 12.9716,
      lng: 77.5946,
      heading: 375,
      speedKmh: 62.5,
      accuracy: 8,
      sentAt: 1_700_000_000_000,
    });

    assert.ok(valid);
    assert.equal(valid.role, 'lead');
    assert.equal(valid.heading, 15);
  });

  it('rejects unsupported versions, invalid coordinates, and out-of-range speeds', () => {
    assert.equal(
      validatePositionPayload({
        v: 2,
        userId: 'u1',
        role: 'rider',
        lat: 12,
        lng: 77,
        heading: 0,
        speedKmh: 20,
        accuracy: 5,
        sentAt: 1000,
      }),
      null,
    );
    assert.equal(
      validatePositionPayload({
        v: 1,
        userId: 'u1',
        role: 'rider',
        lat: 95,
        lng: 77,
        heading: 0,
        speedKmh: 20,
        accuracy: 5,
        sentAt: 1000,
      }),
      null,
    );
    assert.equal(
      validatePositionPayload({
        v: 1,
        userId: 'u1',
        role: 'rider',
        lat: 12,
        lng: 77,
        heading: 0,
        speedKmh: -4,
        accuracy: 5,
        sentAt: 1000,
      }),
      null,
    );
  });
});

describe('validateAlertPayload / Leave / RideEnd', () => {
  it('validates HOLD_UP alert, leave, and ride_end payloads', () => {
    const alert = validateAlertPayload({
      v: 1,
      userId: 'sweep-1',
      role: 'sweep',
      alertType: 'HOLD_UP',
      sentAt: 123456,
    });
    assert.equal(alert?.alertType, 'HOLD_UP');

    assert.equal(
      validateAlertPayload({
        v: 1,
        userId: 'sweep-1',
        role: 'sweep',
        alertType: 'OTHER',
        sentAt: 123456,
      }),
      null,
    );

    const leave = validateLeavePayload({
      v: 1,
      userId: 'u2',
      role: 'rider',
      sentAt: 123456,
    });
    assert.equal(leave?.userId, 'u2');

    const rideEnd = validateRideEndPayload({
      v: 1,
      userId: 'host-1',
      sentAt: 123456,
    });
    assert.equal(rideEnd?.userId, 'host-1');
  });
});
