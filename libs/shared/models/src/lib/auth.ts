import { z } from 'zod';
import type { ApiErrorDto } from './errors';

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

export const emailCodeStartSchema = z.object({ email: emailSchema });
export type EmailCodeStartRequest = z.input<typeof emailCodeStartSchema>;

export const emailCodeVerifySchema = z.object({
  email: emailSchema,
  code: otpCodeSchema,
  tokenTransport: tokenTransportSchema.default('cookie'),
});
export type EmailCodeVerifyRequest = z.input<typeof emailCodeVerifySchema>;

export const googleSignInSchema = z.object({
  /** The ID token from Google sign-in (native plugin or the web button). */
  idToken: idTokenSchema,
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
  tokenTransport: tokenTransportSchema.default('cookie'),
});
export type AppleSignInRequest = z.input<typeof appleSignInSchema>;

/** Refresh and sign-out: the native apps send the token; the web sends the cookie and no body. */
export const refreshTokenBodySchema = z
  .object({ refreshToken: z.string().min(20).max(200).optional() })
  .optional();
export type RefreshTokenRequest = z.input<typeof refreshTokenBodySchema>;

/** The signed-in person, as they see themselves. */
export interface MeDto {
  id: string;
  /** Verified email, or null (for example an Apple sign-in that hid the address and matched no account). */
  email: string | null;
  displayName: string | null;
  roles: UserRole[];
}

export interface EmailCodeSentDto {
  /** The same answer whether or not the address has an account. */
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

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
  | 'email_not_sent';

export interface AuthErrorDto extends ApiErrorDto {
  code: AuthErrorCode;
  attemptsLeft?: number;
}
