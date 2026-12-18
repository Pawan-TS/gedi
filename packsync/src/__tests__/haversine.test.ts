import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  angularDeltaDegrees,
  bearingDegrees,
  formatDistanceCompact,
  haversineDistanceMeters,
} from '@/services/geo/haversine';

describe('haversineDistanceMeters', () => {
  it('returns 0 for identical coordinates', () => {
    const p = { latitude: 12.9716, longitude: 77.5946 };
    assert.equal(haversineDistanceMeters(p, p), 0);
  });

  it('matches known Bengaluru-to-Mysuru straight-line distance (~128 km)', () => {
    const bengaluru = { latitude: 12.9716, longitude: 77.5946 };
    const mysuru = { latitude: 12.2958, longitude: 76.6394 };
    const meters = haversineDistanceMeters(bengaluru, mysuru);
    const km = meters / 1000;
    assert.ok(km > 125 && km < 131, `expected ~128 km, got ${km}`);
  });
});

describe('angularDeltaDegrees', () => {
  it('handles 0/360 wrap-around cleanly', () => {
    assert.equal(angularDeltaDegrees(350, 10), 20);
    assert.equal(angularDeltaDegrees(10, 350), 20);
    assert.equal(angularDeltaDegrees(0, 180), 180);
    assert.equal(angularDeltaDegrees(725, 5), 0);
  });
});

describe('bearingDegrees', () => {
  it('computes cardinal bearings accurately', () => {
    const start = { latitude: 12.0, longitude: 77.0 };
    const north = { latitude: 13.0, longitude: 77.0 };
    const east = { latitude: 12.0, longitude: 78.0 };

    assert.ok(Math.abs(bearingDegrees(start, north) - 0) < 0.01);
    assert.ok(Math.abs(bearingDegrees(start, east) - 90) < 0.5);
  });
});

describe('formatDistanceCompact', () => {
  it('formats meters under 1 km and km above 1 km', () => {
    assert.equal(formatDistanceCompact(0), '0 m');
    assert.equal(formatDistanceCompact(452.4), '452 m');
    assert.equal(formatDistanceCompact(1250), '1.3 km');
    assert.equal(formatDistanceCompact(14_600), '15 km');
  });
});
