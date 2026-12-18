import { getEnv } from '@/config/env';
import { getSupabaseClient, isSupabaseConfigured } from '@/services/realtime/supabaseClient';

export interface LiveKitTokenResponse {
  token: string;
  roomName: string;
  livekitUrl: string;
}

export class VoipConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VoipConfigurationError';
  }
}

export async function fetchLiveKitToken(rideId: string): Promise<LiveKitTokenResponse> {
  const env = getEnv();
  if (!isSupabaseConfigured()) {
    throw new VoipConfigurationError('Supabase is not configured for LiveKit token exchange.');
  }

  const supabase = getSupabaseClient();
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session?.access_token) {
    throw new Error('No active authenticated session for LiveKit token exchange.');
  }

  const { data, error } = await supabase.functions.invoke<Record<string, unknown>>(
    'livekit-token',
    {
      body: { rideId },
      headers: {
        Authorization: `Bearer ${sessionData.session.access_token}`,
      },
    },
  );

  if (error) {
    throw new Error(error.message || 'Failed to mint LiveKit room token.');
  }

  const token = typeof data?.token === 'string' ? data.token : '';
  const roomName = typeof data?.roomName === 'string' ? data.roomName : `ride:${rideId}`;
  const serverUrl = typeof data?.livekitUrl === 'string' ? data.livekitUrl : '';
  const livekitUrl = env.livekitUrl || serverUrl;

  if (!token) {
    throw new Error('LiveKit token response missing token.');
  }
  if (!livekitUrl) {
    throw new VoipConfigurationError(
      'EXPO_PUBLIC_LIVEKIT_URL is not set and token server did not provide livekitUrl.',
    );
  }

  return {
    token,
    roomName,
    livekitUrl,
  };
}
