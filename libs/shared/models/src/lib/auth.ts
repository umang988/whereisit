import { z } from 'zod';
import type { ApiErrorDto } from './errors';
import type { MeDto } from './users';

export const USER_ROLES = ['user', 'vendor_owner', 'moderator', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/**
 * Where the API puts the refresh token. `cookie` (the default) sets an
 * httpOnly cookie, for the web app. `body` returns it in the response, for the
 * Android and iOS apps, which keep it in the Keychain or Keystore.
 */
export const tokenTransportSchema = z.enum(['cookie', 'body']);
export type TokenTransport = z.infer<typeof tokenTransportSchema>;

/** An email address, trimmed and lower-cased so one address is one account. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address').max(254));

/** A 6-digit code. Spaces and dashes are dropped, so a pasted "123 456" works. */
export const otpCodeSchema = z
  .string()
  .max(20)
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'));

const idTokenSchema = z.string().min(20).max(8192);

/**
 * The version of the terms of use and community guidelines the person saw
 * (MOD-05): the date they were published. The sign-in screen says that
 * continuing accepts them, so every sign-in carries the version, and the API
 * records it with the sign-in. The app owns the current version, next to the
 * text itself (`TERMS_VERSION` in apps/app).
 */
export const termsVersionSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Unknown terms version');

export const emailCodeStartSchema = z.object({ email: emailSchema });
export type EmailCodeStartRequest = z.input<typeof emailCodeStartSchema>;

export const emailCodeVerifySchema = z.object({
  email: emailSchema,
  code: otpCodeSchema,
  termsVersion: termsVersionSchema,
  tokenTransport: tokenTransportSchema.default('cookie'),
});
export type EmailCodeVerifyRequest = z.input<typeof emailCodeVerifySchema>;

export const googleSignInSchema = z.object({
  /** The ID token from Google sign-in (native plugin or the web button). */
  idToken: idTokenSchema,
  termsVersion: termsVersionSchema,
  tokenTransport: tokenTransportSchema.default('cookie'),
});
export type GoogleSignInRequest = z.input<typeof googleSignInSchema>;

export const appleSignInSchema = z.object({
  /** The identity token from Sign in with Apple. */
  idToken: idTokenSchema,
  /**
   * The raw nonce. Give Apple its SHA-256 (hex) when starting sign-in; the API
   * checks that the token carries that hash, so a leaked token alone is useless.
   */
  nonce: z.string().min(16).max(128),
  /** Apple sends the person's name only on their first sign-in, outside the token. */
  displayName: z.string().trim().min(1).max(60).optional(),
  termsVersion: termsVersionSchema,
  tokenTransport: tokenTransportSchema.default('cookie'),
});
export type AppleSignInRequest = z.input<typeof appleSignInSchema>;

/** Refresh and sign-out: the native apps send the token; the web sends the cookie and no body. */
export const refreshTokenBodySchema = z
  .object({ refreshToken: z.string().min(20).max(200).optional() })
  .optional();
export type RefreshTokenRequest = z.input<typeof refreshTokenBodySchema>;

/** A code was sent (by email for sign-in, by WhatsApp for the phone check). */
export interface CodeSentDto {
  expiresInSeconds: number;
  /** Offer "Resend" after this long. */
  resendAfterSeconds: number;
}

/** The same answer whether or not the address has an account. */
export type EmailCodeSentDto = CodeSentDto;

export interface AuthSessionDto {
  /** Send as `Authorization: Bearer <token>`. Short-lived: refresh before `accessTokenExpiresAt`. */
  accessToken: string;
  accessTokenExpiresAt: string;
  /** Only with `tokenTransport: 'body'`. Single use: every refresh returns a new one. */
  refreshToken?: string;
  refreshTokenExpiresAt: string;
  /** True when this sign-in created the account, so the app can show first-run steps. */
  isNewUser: boolean;
  user: MeDto;
}

/**
 * Machine-readable reasons on auth failures (the `code` of the error body).
 * - `code_wrong` (400): try again; `attemptsLeft` says how many tries remain.
 * - `code_expired` (400), `code_attempts_used` (400): ask for a new code.
 * - `id_token_invalid` (401): Google or Apple sign-in failed its checks; start again.
 * - `access_token_invalid` (401): refresh, then retry the call.
 * - `refresh_token_invalid` (401): signed out; sign in again.
 * - `refresh_token_superseded` (401): a parallel refresh already used this token;
 *   retry once with the newest token (on the web the browser already has it).
 * - `account_suspended` (403), `forbidden` (403).
 * - `provider_not_configured` (503), `email_not_sent` (503): offer another way, or retry later.
 * - `phone_taken` (409): the number is verified on another account; offer support.
 * - `phone_already_verified` (409): this account already has a verified phone.
 * - `whatsapp_not_sent` (503): the code couldn't be sent; retry later.
 * - `phone_required` (403): this action needs a verified phone (AUTH-08); verify, then retry.
 */
export type AuthErrorCode =
  | 'code_wrong'
  | 'code_expired'
  | 'code_attempts_used'
  | 'id_token_invalid'
  | 'access_token_invalid'
  | 'refresh_token_invalid'
  | 'refresh_token_superseded'
  | 'account_suspended'
  | 'forbidden'
  | 'provider_not_configured'
  | 'email_not_sent'
  | 'phone_taken'
  | 'phone_already_verified'
  | 'whatsapp_not_sent'
  | 'phone_required';

export interface AuthErrorDto extends ApiErrorDto {
  code: AuthErrorCode;
  attemptsLeft?: number;
}
