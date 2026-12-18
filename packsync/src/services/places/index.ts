import * as Crypto from 'expo-crypto';

import { getEnv } from '@/config/env';
import type { PlacesProvider } from '@/types/places';
import { GooglePlacesProvider } from './GooglePlacesProvider';

let singletonProvider: PlacesProvider | null = null;

export function getPlacesProvider(): PlacesProvider {
  if (!singletonProvider) {
    const { googlePlacesApiKey } = getEnv();
    singletonProvider = new GooglePlacesProvider({
      apiKey: googlePlacesApiKey,
      generateSessionToken: () => Crypto.randomUUID(),
    });
  }
  return singletonProvider;
}
