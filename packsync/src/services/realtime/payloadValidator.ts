import type {
  AlertPayload,
  LeavePayload,
  PositionPayload,
  RideEndPayload,
  RiderRole,
} from '@/types/events';

const VALID_ROLES = new Set<RiderRole>(['lead', 'sweep', 'rider']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidRole(value: unknown): value is RiderRole {
  return typeof value === 'string' && VALID_ROLES.has(value as RiderRole);
}

function isValidLatLng(lat: number, lng: number): boolean {
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function validatePositionPayload(raw: unknown): PositionPayload | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  if (raw.v !== 1) {
    return null;
  }
  if (!isNonEmptyString(raw.userId) || !isValidRole(raw.role)) {
    return null;
  }
  if (!isFiniteNumber(raw.lat) || !isFiniteNumber(raw.lng)) {
    return null;
  }
  if (!isValidLatLng(raw.lat, raw.lng)) {
    return null;
  }
  if (!isFiniteNumber(raw.speedKmh) || raw.speedKmh < 0 || raw.speedKmh > 400) {
    return null;
  }
  if (!isFiniteNumber(raw.sentAt) || raw.sentAt <= 0) {
    return null;
  }

  let heading: number | null = null;
  if (raw.heading !== null && raw.heading !== undefined) {
    if (!isFiniteNumber(raw.heading)) {
      return null;
    }
    heading = ((raw.heading % 360) + 360) % 360;
  }

  let accuracy: number | null = null;
  if (raw.accuracy !== null && raw.accuracy !== undefined) {
    if (!isFiniteNumber(raw.accuracy) || raw.accuracy < 0) {
      return null;
    }
    accuracy = raw.accuracy;
  }

  return {
    v: 1,
    userId: raw.userId,
    role: raw.role,
    lat: raw.lat,
    lng: raw.lng,
    heading,
    speedKmh: raw.speedKmh,
    accuracy,
    sentAt: raw.sentAt,
  };
}

export function validateAlertPayload(raw: unknown): AlertPayload | null {
  if (!isPlainObject(raw) || raw.v !== 1) {
    return null;
  }
  if (!isNonEmptyString(raw.userId) || !isValidRole(raw.role)) {
    return null;
  }
  if (raw.alertType !== 'HOLD_UP') {
    return null;
  }
  if (!isFiniteNumber(raw.sentAt) || raw.sentAt <= 0) {
    return null;
  }
  return {
    v: 1,
    userId: raw.userId,
    role: raw.role,
    alertType: 'HOLD_UP',
    sentAt: raw.sentAt,
  };
}

export function validateLeavePayload(raw: unknown): LeavePayload | null {
  if (!isPlainObject(raw) || raw.v !== 1) {
    return null;
  }
  if (!isNonEmptyString(raw.userId) || !isValidRole(raw.role)) {
    return null;
  }
  if (!isFiniteNumber(raw.sentAt) || raw.sentAt <= 0) {
    return null;
  }
  return {
    v: 1,
    userId: raw.userId,
    role: raw.role,
    sentAt: raw.sentAt,
  };
}

export function validateRideEndPayload(raw: unknown): RideEndPayload | null {
  if (!isPlainObject(raw) || raw.v !== 1) {
    return null;
  }
  if (!isNonEmptyString(raw.userId)) {
    return null;
  }
  if (!isFiniteNumber(raw.sentAt) || raw.sentAt <= 0) {
    return null;
  }
  return {
    v: 1,
    userId: raw.userId,
    sentAt: raw.sentAt,
  };
}
