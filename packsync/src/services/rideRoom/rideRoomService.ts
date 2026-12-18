import type { RiderRole } from '@/types/events';
import type { SavedDestination } from '@/types/places';
import type { ActiveRide, RideMemberProfile } from '@/types/ride';
import { ensureAnonymousSession, getSupabaseClient } from '@/services/realtime/supabaseClient';

interface RpcRideRow {
  id: string;
  pin: string;
  status: 'active' | 'ended';
  host_id: string;
  destination_place_id: string | null;
  destination_name: string | null;
  destination_formatted_address: string | null;
  destination_lat: number | null;
  destination_lng: number | null;
  created_at: string;
  expires_at: string;
}

interface MemberQueryRow {
  user_id: string;
  role: RiderRole;
  joined_at: string;
  profiles: { display_name: string } | { display_name: string }[] | null;
}

function mapRpcRowToRide(row: RpcRideRow, role: RiderRole): ActiveRide {
  const hasDestination =
    row.destination_place_id &&
    row.destination_name &&
    row.destination_lat != null &&
    row.destination_lng != null;

  return {
    id: row.id,
    pin: row.pin.trim(),
    status: row.status,
    hostId: row.host_id,
    role,
    destination: hasDestination
      ? {
          placeId: row.destination_place_id!,
          name: row.destination_name!,
          formattedAddress: row.destination_formatted_address ?? '',
          latitude: row.destination_lat!,
          longitude: row.destination_lng!,
        }
      : null,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

function mapRideError(error: { message?: string; code?: string }, role: RiderRole): Error {
  const msg = error.message ?? '';
  if (error.code === '23505' || msg.includes('idx_ride_members_one_active_')) {
    const roleLabel = role === 'lead' ? 'Lead' : role === 'sweep' ? 'Sweep' : 'Role';
    return new Error(
      `This ride already has an active ${roleLabel}. Choose Rider or another open role.`,
    );
  }
  if (msg.includes('RATE_LIMITED')) {
    return new Error('Too many failed PIN attempts. Wait 5 minutes and try again.');
  }
  if (msg.includes('RIDE_NOT_FOUND')) {
    return new Error('No active ride matches that 4-digit PIN.');
  }
  if (msg.includes('INVALID_PIN_FORMAT')) {
    return new Error('Enter a valid 4-digit numeric PIN.');
  }
  return new Error(msg || 'Unable to connect to ride room.');
}

export const rideRoomService = {
  async createRide(
    displayName: string,
    role: RiderRole,
    destination: SavedDestination | null,
  ): Promise<ActiveRide> {
    await ensureAnonymousSession(displayName);
    const supabase = getSupabaseClient();

    const { data, error } = await supabase.rpc('create_ride', {
      _role: role,
      _dest_place_id: destination?.placeId ?? null,
      _dest_name: destination?.name ?? null,
      _dest_formatted_address: destination?.formattedAddress ?? null,
      _dest_lat: destination?.latitude ?? null,
      _dest_lng: destination?.longitude ?? null,
    });

    if (error) {
      throw mapRideError(error, role);
    }

    const row = Array.isArray(data)
      ? (data[0] as RpcRideRow | undefined)
      : (data as RpcRideRow | null);
    if (!row) {
      throw new Error('Ride creation returned no data.');
    }

    return mapRpcRowToRide(row, role);
  },

  async joinRideByPin(displayName: string, pin: string, role: RiderRole): Promise<ActiveRide> {
    await ensureAnonymousSession(displayName);
    const supabase = getSupabaseClient();

    const { data, error } = await supabase.rpc('join_ride_by_pin', {
      _pin: pin.trim(),
      _role: role,
    });

    if (error) {
      throw mapRideError(error, role);
    }

    const row = Array.isArray(data)
      ? (data[0] as RpcRideRow | undefined)
      : (data as RpcRideRow | null);
    if (!row) {
      throw new Error('Ride join returned no data.');
    }

    return mapRpcRowToRide(row, role);
  },

  async fetchRideMembers(rideId: string): Promise<Record<string, RideMemberProfile>> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('ride_members')
      .select('user_id, role, joined_at, profiles(display_name)')
      .eq('ride_id', rideId)
      .is('left_at', null);

    if (error) {
      throw new Error(`Failed to fetch ride members: ${error.message}`);
    }

    const members: Record<string, RideMemberProfile> = {};
    for (const row of (data ?? []) as MemberQueryRow[]) {
      const profileObj = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      members[row.user_id] = {
        userId: row.user_id,
        displayName: profileObj?.display_name ?? 'Rider',
        role: row.role,
        joinedAt: row.joined_at,
      };
    }
    return members;
  },

  async leaveRide(rideId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('leave_ride', {
      _ride_id: rideId,
    });
    if (error) {
      throw new Error(`Failed to leave ride: ${error.message}`);
    }
  },
};
