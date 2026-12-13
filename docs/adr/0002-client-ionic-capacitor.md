# 0002. Client: Ionic Angular with Capacitor

Date: 2026-12-13   Status: Accepted (founder approved building on the proposed stack)

## Context
The product needs a website, an Android app and an iOS app, and the founder chose Angular.

## Decision
One Ionic Angular app (`apps/app`) built for the web and wrapped with Capacitor for Android and iOS. A separate Angular web app (`apps/console`) serves the business portal and admin.

## Alternatives considered
| Option | Pros | Cons | Why not |
|---|---|---|---|
| Flutter or React Native for mobile | Very good native feel | A second language and codebase | Doubles UI work |
| Three native apps | Best platform fit | Three codebases | Far beyond a small team |

## Consequences
- Native features (push, location, camera, share, secure storage) come from Capacitor plugins.
- iOS builds need macOS and Xcode.
- Public pages for search engines will need a separate server-rendered site (ADR-016, release 3).
