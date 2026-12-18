import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.100.0';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signLiveKitJwt(
  apiKey: string,
  apiSecret: string,
  payload: Record<string, unknown>,
): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(apiSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signature = await crypto.subtle.sign(
    'HMAC',
    cryptoKey,
    new TextEncoder().encode(signingInput),
  );

  return `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const livekitApiKey = Deno.env.get('LIVEKIT_API_KEY') ?? '';
  const livekitApiSecret = Deno.env.get('LIVEKIT_API_SECRET') ?? '';
  const livekitUrl = Deno.env.get('LIVEKIT_URL') ?? '';

  if (!supabaseUrl || !supabaseAnonKey || !livekitApiKey || !livekitApiSecret) {
    return jsonResponse({ error: 'LiveKit token service is not configured on server' }, 500);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing bearer authorization token' }, 401);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: { Authorization: authHeader },
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return jsonResponse({ error: 'Invalid or expired Supabase session' }, 401);
  }

  let rideId = '';
  try {
    const parsed = (await req.json()) as { rideId?: unknown };
    rideId = typeof parsed.rideId === 'string' ? parsed.rideId.trim() : '';
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400);
  }

  if (!UUID_REGEX.test(rideId)) {
    return jsonResponse({ error: 'Invalid rideId format' }, 400);
  }

  // Enforce active membership and active non-expired ride via RLS-scoped query
  const { data: membership, error: memberError } = await supabase
    .from('ride_members')
    .select('role, status, rides!inner(id, status, expires_at)')
    .eq('ride_id', rideId)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (memberError || !membership) {
    return jsonResponse({ error: 'Rider is not an active member of this ride' }, 403);
  }

  const rideRow = Array.isArray(membership.rides) ? membership.rides[0] : membership.rides;
  if (!rideRow || rideRow.status !== 'active') {
    return jsonResponse({ error: 'Ride has already ended' }, 403);
  }

  if (rideRow.expires_at && new Date(rideRow.expires_at).getTime() <= Date.now()) {
    return jsonResponse({ error: 'Ride room has expired' }, 403);
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .maybeSingle();

  const roomName = `ride:${rideId}`;
  const nowSeconds = Math.floor(Date.now() / 1000);
  const ttlSeconds = 4 * 60 * 60; // 4-hour room grant

  const token = await signLiveKitJwt(livekitApiKey, livekitApiSecret, {
    iss: livekitApiKey,
    sub: user.id,
    nbf: nowSeconds,
    iat: nowSeconds,
    exp: nowSeconds + ttlSeconds,
    name: profile?.display_name ?? 'Rider',
    metadata: JSON.stringify({
      role: membership.role,
    }),
    video: {
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canPublishSources: ['microphone'],
    },
  });

  return jsonResponse({
    token,
    roomName,
    ...(livekitUrl ? { livekitUrl } : {}),
  });
});
