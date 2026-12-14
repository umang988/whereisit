/**
 * Settings that change between environments, in one place.
 */
export const appSettings = {
  /**
   * The web app, and native builds using live reload, reach the API through the
   * dev server's `/api` proxy. A native release build needs the absolute API URL;
   * it is set when the API is deployed.
   */
  apiBaseUrl: '/api',

  /**
   * Sign-in options. Each stays hidden until its IDs are set; the email code
   * always works. The API needs the same IDs in GOOGLE_CLIENT_IDS and
   * APPLE_CLIENT_IDS.
   */
  auth: {
    google: {
      /** OAuth client of type "Web application": the web button, and Android's server client ID. */
      webClientId: '',
      /** OAuth client of type "iOS". */
      iosClientId: '',
    },
    apple: {
      /** Sign in with Apple on iOS, through the system sheet (needs the capability in Xcode). */
      ios: false,
      /** For the web: the Services ID, and the return URL registered for it (an https page). */
      webServicesId: '',
      webRedirectUrl: '',
    },
  },

  /**
   * Where "Contact support" writes to. A reserved placeholder (.invalid) until
   * the domain is chosen (PRD §14, question 3), so no mail goes to a stranger.
   */
  supportEmail: 'support@whereisit.invalid',

  /**
   * The map (ADR-008). OpenFreeMap serves OpenStreetMap tiles with no key or
   * account: enough to build and test with. The provider chosen in the maps
   * spike replaces this style. Address search goes through the API.
   */
  map: {
    styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
  },

  deepLinks: {
    /** Custom URL scheme, for example `whereisit://requests/123`. */
    scheme: 'whereisit',
    /**
     * Web hosts whose https links open in the app (Android App Links, iOS Universal
     * Links). Empty until the domain is chosen (PRD §14, question 3).
     */
    webHosts: [] as readonly string[],
  },
} as const;
