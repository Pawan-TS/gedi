export interface PlacePrediction {
  placeId: string;
  primaryText: string;
  secondaryText: string;
  fullText: string;
}

export interface PlaceDetails {
  placeId: string;
  name: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
}

export interface SavedDestination {
  placeId: string;
  name: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
}

export interface AutocompleteOptions {
  biasCoordinate?: {
    latitude: number;
    longitude: number;
  };
  signal?: AbortSignal;
}

export interface PlacesProvider {
  beginSession(): string;
  endSession(): void;
  getActiveSessionToken(): string;
  autocomplete(query: string, options?: AutocompleteOptions): Promise<PlacePrediction[]>;
  getPlaceDetails(placeId: string, signal?: AbortSignal): Promise<PlaceDetails>;
}
