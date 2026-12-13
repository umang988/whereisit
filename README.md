# WhereIsIt

Ask people nearby where to find things and services in a new city. Product and plan: [docs/product/PRD.md](docs/product/PRD.md). Build plan and session log: [docs/pm/BUILD-SESSIONS.md](docs/pm/BUILD-SESSIONS.md).

## Projects

| Path | What it is |
|---|---|
| `apps/app` | Ionic Angular client for web, Android (`android/`) and iOS (`ios/`), built with Capacitor |
| `apps/console` | Angular web console: business portal and admin |
| `apps/api` | NestJS API, Drizzle ORM, PostgreSQL + PostGIS |
| `libs/shared/models` | Types and Zod schemas shared by all projects |
| `libs/shared/api-client` | Typed Angular client for the API (`@whereisit/api-client`) |
| `libs/ui/tokens` | Design tokens (`--wi-*` CSS custom properties) mapped onto Ionic; placeholder values until the visual identity is set |

## Setup

Requires Node 26 (npm 11).

```bash
npm ci
cp .env.example .env
```

### Local database (pick one)

- **Docker:** `docker compose up -d db`, then set `DB_POOL_MAX=10` in `.env`.
- **No Docker:** `npm run db:dev` in its own terminal. It runs PGlite (Postgres compiled to WebAssembly) with PostGIS and keeps data in `.data/pglite`. PostGIS in PGlite is experimental: fine for development, never for production. Keep `DB_POOL_MAX=1`. If another Postgres already uses port 5432, set `DEV_DB_PORT=5433` for `db:dev` and use port 5433 in `DATABASE_URL`.

Then create the tables and load development data (a stand-in city, Pune, until the launch city is chosen):

```bash
npm run db:migrate
npm run db:seed
```

### Run

```bash
npm run start:api       # http://localhost:3000/api/health
npm run start:app       # http://localhost:4200 (also starts the API; proxies /api to it)
npm run start:console   # http://localhost:4300
```

The API's port is `API_PORT`, not `PORT`: Nx loads `.env` into every task, and Angular's dev server would take `PORT` for itself.

### Signing in during development

With `EMAIL_TRANSPORT=console` (the default) the API doesn't send email: it prints each sign-in email, code included, in its log. Ask for a code with `POST /api/auth/email/start`, read it from the API's output, then `POST /api/auth/email/verify`. Google and Apple sign-in stay off until `GOOGLE_CLIENT_IDS` and `APPLE_CLIENT_IDS` are set. Development has built-in auth secrets; production refuses to start without real ones (see `.env.example`).

### Photos during development

With `MEDIA_STORAGE=local` (the default) uploads go to `.data/media` and the API serves them from `/api/media/local`, so no bucket or Docker is needed. The app still uses presigned uploads: the API signs a short-lived local URL the same way S3 would. Images are re-encoded as WebP without metadata when the upload completes. For a real bucket set `MEDIA_STORAGE=s3` and the `S3_*` settings in `.env.example`.

### Android and iOS

The native projects live in `apps/app/android` and `apps/app/ios` and are committed. Capacitor commands run from `apps/app` (the Nx targets do this for you).

```bash
npm run app:android                 # build, sync and run on a connected device or emulator
npx nx run app:cap-open-android     # open in Android Studio
npm run app:sync                    # build and sync both platforms (macOS: iOS needs it)
npx nx run app:cap-sync-android     # build and sync Android only (Windows)
```

- **Android** needs JDK 21 and the Android SDK, with `JAVA_HOME` and `ANDROID_HOME` set. Android Studio brings both, plus the emulator; for a phone with USB or wireless debugging, the SDK and a JDK are enough. With more than one device attached, pick one: `npm run app:android -- --target <id from adb devices>`.
- **iOS** needs macOS and Xcode. Run `npm run app:sync` on the Mac first: Capacitor links its Swift packages with symlinks, which Windows can't create, so the iOS project is only complete after a sync on macOS. Then `npx nx run app:cap-open-ios`.
- **Live reload on a device or emulator:** run `npx nx serve app --host 127.0.0.1`, forward the port with `adb reverse tcp:4200 tcp:4200` (works over USB and wireless debugging), set `CAP_SERVER_URL=http://localhost:4200`, then `npm run app:android`. The app loads from the dev server and reaches the API through its proxy, and nothing is exposed to the network. Use `127.0.0.1` rather than the default `localhost`: on Windows the dev server then listens on IPv6 only, adb connects over IPv4, and the app shows `ERR_EMPTY_RESPONSE`. Live reload also makes Capacitor allow plain HTTP in the Android manifest (`res/xml/network_security_config.xml`); a sync without `CAP_SERVER_URL` (`npx nx run app:cap-sync-android`) removes it again, so never commit those changes.
- **Deep links:** `whereisit://<path>` opens the app at that path, for example `adb shell am start -a android.intent.action.VIEW -d "whereisit://explore"`. https App Links and Universal Links are added once the domain is chosen.

## Checks

```bash
npm run verify          # lint, type-check, test and build every project (same as CI)
```

API tests start their own embedded Postgres + PostGIS, so they need no database running.

## Database changes

Edit the schema in `apps/api/src/db/schema/`, then `npm run db:generate` to write a migration to `apps/api/drizzle/`, review the SQL, and `npm run db:migrate`.
