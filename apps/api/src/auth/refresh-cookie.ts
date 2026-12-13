import type { CookieOptions, Request, Response } from 'express';
import { API_PREFIX } from '../app/configure-app';

/**
 * The web app's refresh token: httpOnly, so page scripts can't read it, and
 * sent only to the auth routes. SameSite=Strict: the web app and the API must
 * be on the same site (for example app.example.in and api.example.in).
 */
export const REFRESH_COOKIE = 'wi_refresh';

const options = (secure: boolean): CookieOptions => ({
  httpOnly: true,
  // Off only in development, so the app also works from a phone on the LAN over http.
  secure,
  sameSite: 'strict',
  path: `/${API_PREFIX}/auth`,
});

export function setRefreshCookie(
  res: Response,
  token: string,
  expires: Date,
  secure: boolean,
): void {
  res.cookie(REFRESH_COOKIE, token, { ...options(secure), expires });
}

export function clearRefreshCookie(res: Response, secure: boolean): void {
  res.clearCookie(REFRESH_COOKIE, options(secure));
}

/** Reads the cookie from the header (no cookie-parser needed for one cookie). */
export function readRefreshCookie(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === REFRESH_COOKIE) {
      return decodeURIComponent(part.slice(separator + 1).trim()) || undefined;
    }
  }
  return undefined;
}
