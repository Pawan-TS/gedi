# PackSync — Mobile Client (MVP Complete: Milestones 1–4)

PackSync is a battery-efficient, glove-friendly motorcycle group-riding companion built with **Expo SDK 58**, **React Native 0.88**, **Expo Router**, **Mapbox Maps SDK v11 (`@rnmapbox/maps`)**, **Google Places API (New)**, **Supabase**, and **LiveKit VoIP (`@livekit/react-native`)**.

> **Native Build Requirement:** PackSync uses custom native modules (`@rnmapbox/maps`, `@livekit/react-native`, `@livekit/react-native-webrtc`, `react-native-mmkv`, background `expo-task-manager`). **Expo Go is not supported.** Always run via an Expo Development Build (`expo-dev-client`) or EAS Build.

---

## 1. Prerequisites

- **Node.js** `>= 22.13`
- **EAS CLI**: `npm install -g eas-cli` and `eas login`
- **Mapbox Account**:
  - Public access token (`pk.*`) for fetching dark map styles/tiles (`EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN`).
  - _(Optional legacy build secret)_ Secret token (`sk.*`) with `DOWNLOADS:READ` scope (`MAPBOX_DOWNLOADS_TOKEN`) if your CI environment requires authenticated Mapbox Maven/CocoaPods downloads.
- **Google Cloud Project**:
  - Enable **Places API (New)**.
  - Create an API key restricted by **Android package (`com.packsync.app`) + SHA-1** and **iOS Bundle ID (`com.packsync.app`)**, and restricted strictly to **Places API (New)**.
- **Physical iOS / Android Device**: Background GPS, battery %, and Mapbox hardware acceleration cannot be reliably tested on simulators.

---

## 2. Environment Setup

1. Install dependencies inside `packsync/`:

   ```bash
   cd packsync
   npm install
   ```

2. Copy `.env.example` to `.env`:

   ```bash
   cp .env.example .env
   ```

3. Fill in your client keys in `.env`:

   ```bash
   EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN="pk.your_mapbox_public_token"
   EXPO_PUBLIC_GOOGLE_PLACES_API_KEY="your_restricted_places_new_key"
   EXPO_PUBLIC_SUPABASE_URL="https://your-project-ref.supabase.co"
   EXPO_PUBLIC_SUPABASE_ANON_KEY="your_supabase_anon_key"
   EXPO_PUBLIC_LIVEKIT_URL="wss://your-livekit-project.livekit.cloud"
   ```

4. Push database migrations, deploy the LiveKit token Edge Function, and enable Anonymous Auth in Supabase:

   ```bash
   supabase link --project-ref your-project-ref
   supabase db push
   supabase secrets set LIVEKIT_API_KEY="your_livekit_api_key" LIVEKIT_API_SECRET="your_livekit_api_secret" LIVEKIT_URL="wss://your-livekit-project.livekit.cloud"
   supabase functions deploy livekit-token
   ```

   In Supabase Dashboard -> **Authentication -> Providers / Sign In**, enable **Allow anonymous sign-ins**. Never place `LIVEKIT_API_KEY` or `LIVEKIT_API_SECRET` in client `.env` or `EXPO_PUBLIC_*` variables.

5. Register build-time secrets in EAS (never commit `.env` or put `sk.` tokens in `EXPO_PUBLIC_*`):

   ```bash
   eas secret:create --scope project --name MAPBOX_DOWNLOADS_TOKEN --value "sk.your_downloads_read_token"
   ```

---

## 3. Native Prebuild & EAS Development Client

All native permissions and SDK hooks live in `app.config.ts` via config plugins (`@rnmapbox/maps`, `expo-location`, `expo-router`, `expo-dev-client`, `@livekit/react-native-expo-plugin`, `@config-plugins/react-native-webrtc`). Never hand-edit `ios/` or `android/`.

### Generate Native Projects Locally (Optional Verification)

```bash
npx expo prebuild --clean
```

### Build Development Client with EAS

```bash
# Android APK (recommended first build for India rider testing)
eas build --profile development --platform android

# iOS internal development build (requires Apple Developer device registration)
eas build --profile development --platform ios
```

### Install & Run the Dev Client

1. Download and install the built `.apk` (Android) or `.ipa` (iOS) from the EAS build URL onto your physical phone.
2. Start the Metro bundler for dev-client:

   ```bash
   npx expo start --dev-client
   ```

3. Open **PackSync** on your device and scan the QR code (or connect over USB via `adb reverse tcp:8081 tcp:8081`).

---

## 4. Verification Commands

```bash
npm run typecheck     # Strict TypeScript check
npm run lint          # ESLint (eslint-config-expo)
npm run format:check  # Prettier formatting check
npm test              # Pure unit tests (adaptive polling, Haversine, Google Places)
```

---

## 5. Troubleshooting

- **Mapbox Android/iOS build fails with `401 Unauthorized`:** Ensure `MAPBOX_DOWNLOADS_TOKEN` (or `RNMAPBOX_MAPS_DOWNLOAD_TOKEN`) has the `DOWNLOADS:READ` scope and is configured as an EAS secret or shell environment variable during `prebuild` / EAS Build.
- **Map renders blank black tiles:** Verify `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN` starts with `pk.` and has no URL/bundle restrictions blocking `com.packsync.app`.
- **Google Places returns `403` / `PERMISSION_DENIED`:** Confirm **Places API (New)** (not legacy Places API) is enabled in Google Cloud Console, and that your key's SHA-1 matches your EAS development keystore (`eas credentials`).
- **Background location stops after 1–2 minutes on Android:**
  - Confirm `POST_NOTIFICATIONS` was granted (required on Android 13+ for the foreground service notification).
  - Confirm Location permission is set to **Allow all the time**.
  - On Xiaomi (MIUI/HyperOS), Realme/Oppo (ColorOS), or Samsung (OneUI), set PackSync battery mode to **Unrestricted** in Android App Info.
