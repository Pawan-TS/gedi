import type { RiderRole } from '@/types/events';
import type { SavedDestination } from '@/types/places';

export type RideStatus = 'active' | 'ended';

export interface ActiveRide {
  id: string;
  pin: string;
  status: RideStatus;
  hostId: string;
  role: RiderRole;
  destination: SavedDestination | null;
  createdAt: string;
  expiresAt: string;
}

export interface RideMemberProfile {
  userId: string;
  displayName: string;
  role: RiderRole;
  joinedAt: string;
}

export interface PackRiderState {
  userId: string;
  displayName: string;
  role: RiderRole;
  lat: number;
  lng: number;
  heading: number | null;
  speedKmh: number;
  accuracy: number | null;
  sentAt: number;
  receivedAtMs: number;
  isGhost: boolean;
  ghostSinceMs: number | null;
}

export interface GhostProjectedPoint {
  latitude: number;
  longitude: number;
}
