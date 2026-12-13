import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Live reload on a device or emulator during development:
 *   1. npx nx serve app --host 0.0.0.0
 *   2. set CAP_SERVER_URL to the dev server as the device sees it
 *      (Android emulator: http://10.0.2.2:4200), then: npx nx run app:cap-run-android
 * The app then loads from the dev server, and `/api` goes through its proxy.
 */
const liveReloadUrl = process.env['CAP_SERVER_URL'];

const config: CapacitorConfig = {
  // Placeholder until the brand and domain are chosen (PRD §14, question 3).
  // Changing it after the first store upload means a new app listing.
  appId: 'com.whereisit.app',
  appName: 'WhereIsIt',
  webDir: '../../dist/apps/app/browser',
  ...(liveReloadUrl ? { server: { url: liveReloadUrl, cleartext: true } } : {}),
  plugins: {
    // The sign-in providers we offer; the others are off at run time. The Android
    // build leaves their SDKs out through android/gradle.properties.
    SocialLogin: {
      providers: { google: true, apple: true, facebook: false, twitter: false },
      logLevel: 1,
    },
  },
};

export default config;
