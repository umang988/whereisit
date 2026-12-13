# 0009. Push delivery: FCM for Android only, APNs and Web Push directly

Date: 2026-12-13   Status: Accepted

## Context

Push is central to the product. Helpers hear about nearby requests, askers hear about suggestions, and the outcome prompt is a push. ADR-0006 removed Firebase from login. On Android, push to phones with Google Play services goes through Firebase Cloud Messaging (FCM) whichever service sends it; OneSignal and AWS SNS use it underneath too. iOS and the web don't need FCM.

## Decision

- **Android:** the FCM HTTP v1 API, with a Firebase project used for messaging and nothing else.
- **iOS:** Apple Push Notification service (APNs) directly, using a token-based (.p8) key. `@capacitor/push-notifications` returns the APNs device token on iOS when the Firebase SDK isn't added.
- **Web:** standard Web Push with VAPID keys (the `web-push` library). On iPhone, web push only works for web apps added to the Home Screen, so iPhone users are pointed to the app.
- The `devices` table stores platform, provider and token. The worker sends through the right provider and removes tokens the provider reports as invalid.

## Alternatives considered

| Option | Pros | Cons | Why not |
|---|---|---|---|
| FCM for every platform | One sending API | Puts the Firebase SDK in the iOS app | Not needed |
| OneSignal or a similar service | Dashboard and audience segments | Another vendor; still uses FCM on Android; per-user pricing as we grow | Our needs are simple |

## Consequences

- Three small senders instead of one, about 2 story points (NOTIF-05).
- **Must do:** a Firebase project and service account for FCM; an APNs key in the Apple developer account; VAPID keys.
- Android phones without Google Play services get no push, but they still see the in-app notification list.
