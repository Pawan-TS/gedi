import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

import { getEnv } from '@/config/env';
import { mmkvStateStorage } from '@/store/mmkv';

const supabaseAuthStorage = {
  getItem: (key: string): string | null => {
    const val = mmkvStateStorage.getItem(`sb:${key}`);
    return typeof val === 'string' ? val : null;
  },
  setItem: (key: string, value: string): void => {
    mmkvStateStorage.setItem(`sb:${key}`, value);
  },
  removeItem: (key: string): void => {
    mmkvStateStorage.removeItem(`sb:${key}`);
  },
};

let client: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  const { supabaseUrl, supabaseAnonKey } = getEnv();
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    const { supabaseUrl, supabaseAnonKey } = getEnv();
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        'Supabase URL and Anon Key are required. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.',
      );
    }

    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: supabaseAuthStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

export async function ensureAnonymousSession(displayName?: string): Promise<Session> {
  const supabase = getSupabaseClient();
  const { data: currentData } = await supabase.auth.getSession();

  let session = currentData.session;
  if (!session) {
    const { data: signInData, error: signInError } = await supabase.auth.signInAnonymously();
    if (signInError || !signInData.session) {
      throw new Error(signInError?.message ?? 'Unable to initialize anonymous rider session.');
    }
    session = signInData.session;
  }

  await supabase.realtime.setAuth(session.access_token);

  if (displayName && displayName.trim().length >= 2) {
    const { error: profileError } = await supabase.from('profiles').upsert(
      {
        id: session.user.id,
        display_name: displayName.trim(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );

    if (profileError) {
      throw new Error(`Failed to save rider profile: ${profileError.message}`);
    }
  }

  return session;
}
