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
