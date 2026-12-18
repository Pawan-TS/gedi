export interface AppEnv {
  mapboxAccessToken: string;
  googlePlacesApiKey: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  livekitUrl: string;
}

export function getEnv(): AppEnv {
  return {
    mapboxAccessToken: process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN ?? '',
    googlePlacesApiKey: process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY ?? '',
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
    livekitUrl: process.env.EXPO_PUBLIC_LIVEKIT_URL ?? '',
  };
}
