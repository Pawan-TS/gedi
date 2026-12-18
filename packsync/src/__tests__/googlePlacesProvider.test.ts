import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PLACES_CONFIG } from '@/config/constants';
import { GooglePlacesProvider, PlacesServiceError } from '@/services/places/GooglePlacesProvider';

describe('GooglePlacesProvider', () => {
  it('sends regionCode=IN, minimal X-Goog-FieldMask, reuses sessionToken, and rotates after details', async () => {
    let tokenSeq = 0;
    const capturedCalls: {
      url: string;
      method: string;
      headers: Record<string, string>;
      body?: Record<string, unknown>;
    }[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const method = init?.method ?? 'GET';
      const body = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : undefined;
      capturedCalls.push({ url, method, headers, ...(body ? { body } : {}) });

      if (url.includes('places:autocomplete')) {
        return new Response(
          JSON.stringify({
            suggestions: [
              {
                placePrediction: {
                  placeId: 'place_123',
                  text: { text: 'Kamat Upachar, NH48, Dobbaspet' },
                  structuredFormat: {
                    mainText: { text: 'Kamat Upachar' },
                    secondaryText: { text: 'NH48, Dobbaspet, Karnataka' },
                  },
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      return new Response(
        JSON.stringify({
          id: 'place_123',
          displayName: { text: 'Kamat Upachar' },
          formattedAddress: 'NH48, Dobbaspet, Karnataka',
          location: { latitude: 13.2345, longitude: 77.2345 },
        }),
        { status: 200 },
      );
    };

    const provider = new GooglePlacesProvider({
      apiKey: 'test-places-key',
      fetchFn: mockFetch,
      generateSessionToken: () => `session-${++tokenSeq}`,
    });

    provider.beginSession();

    const firstResults = await provider.autocomplete('Kamat', {
      biasCoordinate: { latitude: 12.9716, longitude: 77.5946 },
    });
    assert.equal(firstResults.length, 1);
    assert.equal(firstResults[0]?.primaryText, 'Kamat Upachar');

    // Second keystroke within same search session reuses session-1
    await provider.autocomplete('Kamat Upachar');
    assert.equal(capturedCalls[0]?.body?.sessionToken, 'session-1');
    assert.equal(capturedCalls[1]?.body?.sessionToken, 'session-1');
    assert.equal(capturedCalls[0]?.body?.regionCode, 'IN');
    assert.equal(
      capturedCalls[0]?.headers['X-Goog-FieldMask'],
      PLACES_CONFIG.autocompleteFieldMask,
    );

    // Place Details uses the exact same session-1 token
    const details = await provider.getPlaceDetails('place_123');
    assert.equal(details.latitude, 13.2345);
    assert.equal(details.longitude, 77.2345);
    assert.ok(capturedCalls[2]?.url.includes('sessionToken=session-1'));
    assert.equal(capturedCalls[2]?.headers['X-Goog-FieldMask'], PLACES_CONFIG.detailsFieldMask);

    // Next autocomplete automatically starts a fresh session-2 token
    await provider.autocomplete('Nandi Hills');
    assert.equal(capturedCalls[3]?.body?.sessionToken, 'session-2');
  });

  it('throws MISSING_API_KEY when API key is empty', async () => {
    const provider = new GooglePlacesProvider({ apiKey: '' });
    await assert.rejects(
      () => provider.autocomplete('Lonavala'),
      (err: unknown) => err instanceof PlacesServiceError && err.code === 'MISSING_API_KEY',
    );
  });
});
