# api-client

Typed Angular client for the WhereIsIt API (`@whereisit/api-client`), used by the app and, later, the console.

- One class per API module (`GeoApi`, `CatalogApi`, `HealthApi`). Request and response types are the DTOs in `@whereisit/shared-models`, the same types the API returns, so a change on either side fails to compile on the other.
- Every call times out after 20 s and fails with an `ApiError` whose `kind` (`network`, `invalid`, `not-found`, `rate-limited`, `server`, `other`) tells a screen what to show. Screens choose their own words; the server's `message` is for logs.
- Register with `provideHttpClient()` and `provideApiClient({ baseUrl: '/api' })`.

Tests use Angular's `HttpTestingController`: `npx nx test api-client`.
