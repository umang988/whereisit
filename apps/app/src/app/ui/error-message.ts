import { ApiError, apiErrorKind } from '@whereisit/api-client';
import type { Messages } from '../i18n/messages';

/** The server's reason code for a failure, such as `code_wrong`, if it gave one. */
export function errorCode(error: unknown): string | undefined {
  return error instanceof ApiError ? error.code : undefined;
}

/** A number from the error body, such as `attemptsLeft` or `retryAfterSeconds`. */
export function errorNumber(error: unknown, field: string): number | undefined {
  const body = error instanceof ApiError ? error.body : undefined;
  const value = typeof body === 'object' && body ? (body as Record<string, unknown>)[field] : undefined;
  return typeof value === 'number' ? value : undefined;
}

/**
 * Words for failures every form can meet: offline, too many tries, signed
 * out, suspended, or our side failing. Screens handle their own codes first.
 */
export function commonErrorMessage(error: unknown, m: Messages): string {
  const kind = apiErrorKind(error);
  if (kind === 'network') return m.errors.networkShort;
  if (kind === 'rate-limited') {
    return m.errors.rateLimited(errorNumber(error, 'retryAfterSeconds') ?? 60);
  }
  if (errorCode(error) === 'account_suspended') return m.errors.suspended;
  if (kind === 'unauthorized') return m.errors.signedOut;
  return m.errors.serverShort;
}
