export type RiderRole = 'lead' | 'sweep' | 'rider';

export interface PositionPayload {
  v: 1;
  userId: string;
  role: RiderRole;
  lat: number;
  lng: number;
  heading: number | null;
  speedKmh: number;
  accuracy: number | null;
  sentAt: number;
}

export interface AlertPayload {
  v: 1;
  userId: string;
  role: RiderRole;
  alertType: 'HOLD_UP';
  sentAt: number;
}

export interface LeavePayload {
  v: 1;
  userId: string;
  role: RiderRole;
  sentAt: number;
}

export interface RideEndPayload {
  v: 1;
  userId: string;
  sentAt: number;
}

export type RideBroadcastEvent =
  | ({ type: 'pos' } & PositionPayload)
  | ({ type: 'alert' } & AlertPayload)
  | ({ type: 'leave' } & LeavePayload)
  | ({ type: 'ride_end' } & RideEndPayload);
