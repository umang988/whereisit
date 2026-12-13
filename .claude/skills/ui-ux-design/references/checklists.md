# Review checklists

Use these when reviewing a screen or flow. Report findings as: issue, where, severity (0 none - 1 cosmetic - 2 minor - 3 major - 4 blocker), fix.

## Usability heuristics (Nielsen)

1. Visibility of system status - loading, sending, saved and failed states are always shown.
2. Match with the real world - user's words, not system terms ("Ask nearby", not "Create request entity").
3. User control and freedom - undo, cancel, back; drafts survive interruptions.
4. Consistency and standards - same action, same name, same place; platform conventions respected.
5. Error prevention - constraints and confirmation before irreversible or public actions.
6. Recognition rather than recall - show options, recent items, suggestions.
7. Flexibility and efficiency - shortcuts for repeat users (recent localities, saved categories).
8. Aesthetic and minimalist design - every element earns its place.
9. Help users recover from errors - plain message, cause, fix.
10. Help and documentation - contextual hints at the moment of need.

## WCAG 2.2 AA (most-missed items)

- Text contrast at least 4.5:1 (3:1 for large text, icons and UI component boundaries).
- Never rely on colour alone (e.g. sponsored vs community needs a text label too).
- Visible keyboard focus, and focus not hidden by sticky headers or bottom sheets (2.4.11).
- Target size at least 24x24 CSS px (2.5.8) - our mobile minimum is higher anyway.
- Anything done by dragging (map pin, sliders) has a non-drag alternative (2.5.7).
- Every input has a programmatic label; errors are announced to screen readers.
- Images have alt text; decorative ones are hidden from assistive tech.
- Works at 200% zoom and with large system font sizes; no clipped text.
- Respects `prefers-reduced-motion`.
- Help is in a consistent place across screens (3.2.6).
- Don't make people re-enter information they already gave in the same flow (3.3.7).
- Accessible authentication: OTP can be pasted or autofilled, no puzzles (3.3.8).
- Logical reading and focus order; headings structure each screen.

## Mobile and app-store

- Touch targets 44x44 pt / 48x48 dp; primary action in thumb reach.
- Safe areas, notch, keyboard and back gesture handled on both platforms.
- Works offline or degrades clearly; no infinite spinners.
- Permission prompts preceded by a reason; denial has a fallback.
- User-generated content: report, block, and filtering present; contact/support reachable.
- Account deletion available inside the app.
- If any social login is offered on iOS, Sign in with Apple (or an equivalent privacy-focused option) is offered too.
- No purchase of digital goods or ad promotion inside the iOS/Android app unless it uses the store's billing - check the current store rules.

## Trust and safety

- Sponsored/business content labelled in text and visually distinct.
- Evidence shown for recommendations (who, how they know, confirmations).
- Report and block within 2 taps; disclosure of business connection supported.
- Personal location shown only at locality level.
