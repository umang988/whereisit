# 0006. Our own authentication, without Firebase

Date: 2026-12-13   Status: Accepted

## Context

- Login has to work on the web, Android and iOS (Ionic + Capacitor) against the NestJS API.
- The trust model needs "one person, one account", so that businesses can't fake votes and confirmations (PRD §5 and §9).
- The founder chose not to depend on Firebase.
- In India, SMS codes need DLT registration, cost money per message, and attract SMS-pumping fraud. Email codes are almost free, but email addresses are unlimited, so email alone doesn't stop fake accounts.
- When Google sign-in is offered on iOS, Apple requires a privacy-friendly option such as Sign in with Apple.

## Decision

1. **Sign in** with Google, Apple (iOS and web) or a 6-digit email code sent through Amazon SES. This is built in the NestJS `auth` module. The API checks Google and Apple ID tokens itself: signature, audience (our client IDs), issuer, expiry, and Apple's nonce.
2. **Phone checked once per account** by a WhatsApp code, at the first suggestion, vote or confirmation. Posting a request doesn't need it. One account per phone. Indian (+91) numbers only at launch.
3. **Sessions:** a 15-minute JWT access token and a 60-day opaque refresh token. The refresh token is replaced on every use, and reusing an old one is detected. It is stored in the Keychain or Keystore on mobile and in an httpOnly cookie on the web.
4. **Identities live in our Postgres:** `users`, `user_identities`, `auth_sessions` and `otp_challenges` (ARCHITECTURE §5). Accounts with the same verified email are linked.
5. **Native sign-in** on devices goes through one Capacitor social-login plugin (for example `@capgo/capacitor-social-login`), chosen in the Phase 0 spike.

## Alternatives considered

| Option | Pros | Cons | Why not |
|---|---|---|---|
| Firebase Authentication | Fastest to set up; built-in abuse protection; no DLT paperwork | SMS only, no WhatsApp; a third-party dependency on every login | The founder chose to avoid Firebase; WhatsApp suits our users better |
| SMS code at every sign-in | Strong one-person-one-account | Cost on every login; DLT registration; SMS-pumping risk | Costs more and adds friction for a check needed only once |
| Email code only | Almost free, simple | Unlimited free addresses make fake accounts easy | Breaks the trust model |
| A self-hosted auth server (Keycloak, Ory Kratos, SuperTokens) | Less auth code to write | Another service to run, upgrade and secure | Our needs fit in one NestJS module |

## Consequences

- **Easier:** no auth vendor. User data stays in our database, which simplifies data-protection compliance. Phone checks cost about one WhatsApp message per person, ever.
- **Harder:** we own session security, limits on code abuse, and account linking. R1 grows by about 7 points (AUTH-02, AUTH-06, AUTH-07, AUTH-08).
- **Must do:**
  - Meta Business verification and approval of the WhatsApp code template
  - SES production access and the domain's email authentication (SPF, DKIM, DMARC)
  - Google Cloud OAuth clients, including the SHA-1 fingerprints of the debug key, the release key and Google Play's signing key
  - Sign in with Apple configuration
- **Revisit** if more than 30% of people drop out at the phone check, or many don't use WhatsApp. Then add SMS as a second channel, which needs DLT registration.
