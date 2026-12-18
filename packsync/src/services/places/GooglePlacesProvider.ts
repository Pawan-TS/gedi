import { PLACES_CONFIG } from '@/config/constants';
import type {
  AutocompleteOptions,
  PlaceDetails,
  PlacePrediction,
  PlacesProvider,
} from '@/types/places';

export interface GooglePlacesConfig {
  apiKey: string;
  regionCode?: string;
  fetchFn?: typeof fetch;
  generateSessionToken?: () => string;
}

interface GoogleAutocompleteApiResponse {
  suggestions?: {
    placePrediction?: {
      placeId?: string;
      text?: { text?: string };
      structuredFormat?: {
        mainText?: { text?: string };
        secondaryText?: { text?: string };
      };
    };
  }[];
  error?: { message?: string; status?: string };
}

interface GooglePlaceDetailsApiResponse {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: {
    latitude?: number;
    longitude?: number;
  };
  error?: { message?: string; status?: string };
}

function fallbackUuid(): string {
  // RFC4122-v4 compatible fallback when running in non-Expo Node unit tests
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const r = Math.floor(Math.random() * 16);
    const v = char === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export class PlacesServiceError extends Error {
  readonly code: 'MISSING_API_KEY' | 'HTTP_ERROR' | 'INVALID_RESPONSE';

  constructor(code: 'MISSING_API_KEY' | 'HTTP_ERROR' | 'INVALID_RESPONSE', message: string) {
    super(message);
    this.name = 'PlacesServiceError';
    this.code = code;
  }
}

export class GooglePlacesProvider implements PlacesProvider {
  private readonly apiKey: string;
  private readonly regionCode: string;
  private readonly fetchFn: typeof fetch;
  private readonly generateSessionToken: () => string;
  private activeSessionToken: string | null = null;

  constructor(config: GooglePlacesConfig) {
    this.apiKey = config.apiKey;
    this.regionCode = config.regionCode ?? PLACES_CONFIG.regionCode;
    this.fetchFn = config.fetchFn ?? fetch;
    this.generateSessionToken = config.generateSessionToken ?? fallbackUuid;
  }

  beginSession(): string {
    this.activeSessionToken = this.generateSessionToken();
    return this.activeSessionToken;
  }

  endSession(): void {
    this.activeSessionToken = null;
  }

  getActiveSessionToken(): string {
    if (!this.activeSessionToken) {
      return this.beginSession();
    }
    return this.activeSessionToken;
  }

  async autocomplete(query: string, options?: AutocompleteOptions): Promise<PlacePrediction[]> {
    const trimmed = query.trim();
    if (trimmed.length < PLACES_CONFIG.minQueryLength) {
      return [];
    }
    if (!this.apiKey) {
      throw new PlacesServiceError('MISSING_API_KEY', 'Google Places API key is not configured.');
    }

    const sessionToken = this.getActiveSessionToken();

    const requestBody: Record<string, unknown> = {
      input: trimmed,
      sessionToken,
      regionCode: this.regionCode,
      includedRegionCodes: [this.regionCode],
    };

    if (options?.biasCoordinate) {
      requestBody.locationBias = {
        circle: {
          center: {
            latitude: options.biasCoordinate.latitude,
            longitude: options.biasCoordinate.longitude,
          },
          radius: PLACES_CONFIG.biasRadiusMeters,
        },
      };
    }

    const response = await this.fetchFn('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': this.apiKey,
        'X-Goog-FieldMask': PLACES_CONFIG.autocompleteFieldMask,
      },
      body: JSON.stringify(requestBody),
      signal: options?.signal ?? null,
    });

    if (!response.ok) {
      throw new PlacesServiceError(
        'HTTP_ERROR',
        `Places autocomplete failed with status ${response.status}.`,
      );
    }

    const data = (await response.json()) as GoogleAutocompleteApiResponse;
    if (data.error) {
      throw new PlacesServiceError(
        'HTTP_ERROR',
        data.error.message ?? 'Places autocomplete returned an API error.',
      );
    }

    const predictions: PlacePrediction[] = [];
    for (const item of data.suggestions ?? []) {
      const pred = item.placePrediction;
      if (!pred?.placeId) {
        continue;
      }
      const fullText = pred.text?.text?.trim() ?? '';
      const primaryText = pred.structuredFormat?.mainText?.text?.trim() || fullText;
      const secondaryText = pred.structuredFormat?.secondaryText?.text?.trim() ?? '';

      if (!primaryText) {
        continue;
      }

      predictions.push({
        placeId: pred.placeId,
        primaryText,
        secondaryText,
        fullText: fullText || [primaryText, secondaryText].filter(Boolean).join(', '),
      });
    }

    return predictions;
  }

  async getPlaceDetails(placeId: string, signal?: AbortSignal): Promise<PlaceDetails> {
    if (!this.apiKey) {
      throw new PlacesServiceError('MISSING_API_KEY', 'Google Places API key is not configured.');
    }

    const sessionToken = this.getActiveSessionToken();
    const encodedPlaceId = encodeURIComponent(placeId);
    const url = `https://places.googleapis.com/v1/places/${encodedPlaceId}?sessionToken=${encodeURIComponent(sessionToken)}`;

    try {
      const response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': this.apiKey,
          'X-Goog-FieldMask': PLACES_CONFIG.detailsFieldMask,
        },
        signal: signal ?? null,
      });

      if (!response.ok) {
        throw new PlacesServiceError(
          'HTTP_ERROR',
          `Place details failed with status ${response.status}.`,
        );
      }

      const data = (await response.json()) as GooglePlaceDetailsApiResponse;
      if (data.error) {
        throw new PlacesServiceError(
          'HTTP_ERROR',
          data.error.message ?? 'Place details returned an API error.',
        );
      }

      const lat = data.location?.latitude;
      const lng = data.location?.longitude;
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        throw new PlacesServiceError(
          'INVALID_RESPONSE',
          'Place details response is missing coordinates.',
        );
      }

      return {
        placeId: data.id ?? placeId,
        name: data.displayName?.text?.trim() || 'Meetup Point',
        formattedAddress: data.formattedAddress?.trim() ?? '',
        latitude: lat,
        longitude: lng,
      };
    } finally {
      // End/rotate session once a Place Details selection completes so the next search gets a fresh token
      this.endSession();
    }
  }
}
