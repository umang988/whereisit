---
name: ui-ux-design
description: UX and UI design for web and mobile apps built with Angular, Ionic and Capacitor - user flows, information architecture, wireframes, screen specs with every state, design tokens and component specs, accessibility (WCAG 2.2 AA), usability heuristic reviews, microcopy, and trust-and-safety UI for community/marketplace products. Use this whenever the user wants to design, sketch, review or improve a screen, flow, navigation, form, onboarding, empty state or design system, mentions UX, UI, wireframe, mockup, layout, usability or accessibility, or before building any new user-facing screen in this repo. For the visual identity itself (palette, typography, look and feel), use together with the frontend-design skill.
---

# UI/UX design

The job: make the product's main task fast and obvious for a stressed, distracted person on a mid-range phone with a patchy connection, and make it clear why they can trust what they see. Pretty comes after that, and comes from the frontend-design skill.

Design notes live in `docs/design/`. Read `docs/design/UX.md` before designing anything so new screens use the existing navigation, vocabulary and tokens.

## Process

1. **Job** - which persona and job-to-be-done (from `docs/product/PRD.md`) this serves. If none, question whether the screen should exist.
2. **Flow** - the steps from trigger to done, including where people drop out. Write it as a numbered list or a Mermaid flowchart. Count taps for the primary path; every tap needs a reason.
3. **Wireframe** - ASCII or simple boxes first. Layout decisions are cheap to change in text and expensive in code.
4. **Screen spec** - for every screen: purpose, entry points, the one primary action, content hierarchy, and every state: loading (skeleton), empty (an invitation to act), error (what happened + how to fix), offline, partial data, permission denied, success. Plus analytics events and accessibility notes. Missing states are the most common source of "it looks broken" bugs.
5. **Build** with Ionic components and the project's design tokens. Use Ionic's adaptive styling (iOS/Material) rather than fighting platform conventions.
6. **Review** against `references/checklists.md` (heuristics, WCAG 2.2 AA, mobile) and fix before calling it done.

## Mobile-first rules that matter most

- The primary action sits in the thumb zone (bottom of the screen); destructive actions don't.
- Touch targets at least 44x44 pt (iOS) / 48x48 dp (Android), with spacing between them.
- Bottom tab bar with at most 5 destinations; one obvious "create" action.
- Respect safe areas, the on-screen keyboard (inputs must stay visible), and the system back gesture.
- Design for slow networks: skeletons, optimistic UI for votes and likes, retry on failure, images lazy-loaded and resized server-side.
- Ask for permissions (location, notifications, camera) at the moment they're needed, with a one-line reason first, and always offer a manual fallback. A denied permission is a normal state, not an error.

## Forms

One column, labels above fields, validate on blur not on every keystroke, use the right `type`/`inputmode`/`autocomplete` (`tel`, `numeric`, `one-time-code` for OTP so it autofills), keep entered data on error, never ask for information you already have.

## Microcopy

Sentence case. Buttons say exactly what happens ("Post request", not "Submit"), and the same action keeps the same name through the flow. Errors say what went wrong and how to fix it, without apologising or blaming. Keep a glossary in `docs/design/UX.md` so the same thing is never called two names.

## Trust and safety UI (community and marketplace products)

People only act on a recommendation when they can see why to believe it, so trust signals are part of the core design, not decoration.

- Paid content is always labelled ("Sponsored" / "Business") and visually separate from community content. Blurring the two destroys the product's reason to exist.
- Show evidence, not just scores: "Lives 1 km away - 4 years in the city - 12 recommendations confirmed by others" beats 4.3 stars.
- Report and block are reachable in 2 taps or fewer from any user content (also an app-store requirement for UGC apps).
- People recommending a business must be able to disclose a connection to it, and the UI shows that disclosure.
- Protect location privacy: show locality, not exact position, for people; exact pins only for businesses.
- Confirm before publishing anything personal (phone number, address).

## Localisation

Design for 30-40% text expansion. Indic scripts need more line height than Latin. No text baked into images. Format numbers, currency and dates with `Intl` / Angular locale pipes. Externalise every string from day one - retrofitting i18n is a rewrite.

## Design tokens

Define tokens as CSS custom properties and map them onto Ionic's variables (`--ion-color-primary`, `--ion-font-family`, etc.) in one theme file, with light and dark values. Spacing on a 4 px base; a modular type scale; a small set of radii and elevations used to express hierarchy, not applied uniformly. Components reference tokens, never raw hex values, so a rebrand is a one-file change.
