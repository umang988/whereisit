import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiError, AuthApi } from '@whereisit/api-client';
import type { AuthSessionDto, MeDto, TokenTransport } from '@whereisit/shared-models';
import { firstValueFrom } from 'rxjs';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { REFRESH_TOKEN_STORE } from './refresh-token-store';

export type SessionStatus = 'restoring' | 'signed-out' | 'signed-in';

/**
 * Web only: a flag, not a secret, meaning "a refresh cookie should exist".
 * Without it, a visit skips the refresh call that would only answer 401.
 */
export const SIGNED_IN_HINT_KEY = 'wi.signedIn.v1';

/** Refresh this long before the access token expires. */
const REFRESH_MARGIN_MS = 60_000;

/** Refresh answers that mean the session is over. */
const SESSION_OVER = new Set(['refresh_token_invalid', 'refresh_token_superseded', 'account_suspended']);

/**
 * The signed-in person and their tokens (AUTH-07). The access token lives in
 * memory only. The refresh token lives in the Keystore or Keychain on Android
 * and iOS, and in an httpOnly cookie on the web. One refresh runs at a time,
 * because each refresh token works once.
 */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly authApi = inject(AuthApi);
  private readonly tokens = inject(REFRESH_TOKEN_STORE);
  private readonly storage = inject(KEY_VALUE_STORAGE);

  private readonly state = signal<SessionStatus>('restoring');
  private readonly me = signal<MeDto | null>(null);
  private readonly offlineAtStart = signal(false);

  readonly status = this.state.asReadonly();
  readonly user = this.me.asReadonly();
  readonly signedIn = computed(() => this.state() === 'signed-in');
  /** A saved session couldn't be checked for want of a connection; it is retried once online. */
  readonly restoreFailed = this.offlineAtStart.asReadonly();

  /** Android and iOS take the refresh token in the response body; the web gets a cookie. */
  readonly tokenTransport: TokenTransport = this.tokens ? 'body' : 'cookie';

  private access: { token: string; refreshAt: number; expiresAt: number } | null = null;
  private refreshing: Promise<string | null> | null = null;
  private restoring: Promise<void> | null = null;

  /** Restores a saved session at start. Safe to call again: it runs once until it fails. */
  restore(): Promise<void> {
    this.restoring ??= this.runRestore();
    return this.restoring;
  }

  /**
   * A valid access token, refreshed shortly before it expires. Null when not
   * signed in. At start it waits for a saved session to come back, so public
   * calls say who is asking too (a suggestion list shows the viewer's marks).
   */
  async accessToken(): Promise<string | null> {
    if (this.restoring && this.state() === 'restoring') await this.restoring;
    const access = this.access;
    if (!access) return null;
    if (Date.now() < access.refreshAt) return access.token;
    try {
      return await this.refresh();
    } catch (error) {
      // Offline: the old token may still have a minute left.
      if (this.access === access && Date.now() < access.expiresAt) return access.token;
      throw error;
    }
  }

  /**
   * After the API refused `rejected`: a newer token, or null when signed out.
   * Waits for a restore in progress, so calls made at start still succeed.
   */
  async tokenAfterRejection(rejected: string | null): Promise<string | null> {
    if (this.restoring) await this.restoring;
    if (this.access && this.access.token !== rejected) return this.access.token;
    if (!this.signedIn()) return null;
    return this.refresh();
  }

  /**
   * New tokens. Concurrent callers share one refresh. Resolves null when the
   * session is over (signed out elsewhere, reused token, suspended account);
   * rejects when the API couldn't be reached, keeping the session.
   */
  refresh(): Promise<string | null> {
    this.refreshing ??= this.runRefresh().finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  /** Starts a session from a sign-in or refresh answer. */
  async establish(session: AuthSessionDto): Promise<void> {
    if (this.tokens) {
      if (!session.refreshToken) {
        throw new Error('Sign-in answered without a refresh token: send tokenTransport "body"');
      }
      await this.tokens.write(session.refreshToken);
    } else {
      await this.storage.set(SIGNED_IN_HINT_KEY, '1');
    }
    const now = Date.now();
    const lifetime = accessTokenLifetimeMs(session);
    this.access = {
      token: session.accessToken,
      refreshAt: now + lifetime - REFRESH_MARGIN_MS,
      expiresAt: now + lifetime,
    };
    this.me.set(session.user);
    this.offlineAtStart.set(false);
    this.state.set('signed-in');
  }

  /** The person changed (profile saved, phone verified). */
  updateUser(user: MeDto): void {
    if (this.signedIn()) this.me.set(user);
  }

  /**
   * Signs this device out. Works offline: the device forgets the session first,
   * then tells the API if it can (the server's copy lapses on its own otherwise).
   */
  async signOut(): Promise<void> {
    const stored = this.tokens ? await this.tokens.read() : undefined;
    await this.end();
    await firstValueFrom(this.authApi.signOut(stored ?? undefined)).catch(() => undefined);
  }

  /** Signs out every device, this one included. Needs a connection; rejects without one. */
  async signOutEverywhere(): Promise<void> {
    await firstValueFrom(this.authApi.signOutEverywhere());
    await this.end();
  }

  private async runRestore(): Promise<void> {
    this.state.set('restoring');
    const saved = this.tokens
      ? await this.tokens.read()
      : await this.storage.get(SIGNED_IN_HINT_KEY);
    if (!saved) {
      this.state.set('signed-out');
      return;
    }
    try {
      await this.refresh();
    } catch {
      // Offline or the API is down. Keep what is saved and try again when back online.
      this.offlineAtStart.set(true);
      this.state.set('signed-out');
      this.restoring = null;
      globalThis.addEventListener?.('online', () => void this.restore(), { once: true });
    }
  }

  private async runRefresh(retried = false): Promise<string | null> {
    const stored = this.tokens ? await this.tokens.read() : undefined;
    if (this.tokens && !stored) {
      await this.end();
      return null;
    }
    try {
      const session = await firstValueFrom(this.authApi.refresh(stored ?? undefined));
      await this.establish(session);
      return session.accessToken;
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      // Another tab refreshed a moment ago; the browser already holds the newer cookie.
      if (code === 'refresh_token_superseded' && !retried) return this.runRefresh(true);
      if (code && SESSION_OVER.has(code)) {
        await this.end();
        return null;
      }
      throw error;
    }
  }

  private async end(): Promise<void> {
    this.access = null;
    this.me.set(null);
    this.offlineAtStart.set(false);
    this.state.set('signed-out');
    await (this.tokens ? this.tokens.clear() : this.storage.remove(SIGNED_IN_HINT_KEY));
  }
}

/**
 * How long the access token is valid, from its own `iat` and `exp`, so a phone
 * whose clock is wrong still refreshes on time. Falls back to the expiry time.
 */
function accessTokenLifetimeMs(session: AuthSessionDto): number {
  try {
    const payload = session.accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { iat, exp } = JSON.parse(atob(payload)) as { iat?: unknown; exp?: unknown };
    if (typeof iat === 'number' && typeof exp === 'number' && exp > iat) return (exp - iat) * 1000;
  } catch {
    // Not a JWT we can read: use the expiry time below.
  }
  return Math.max(0, Date.parse(session.accessTokenExpiresAt) - Date.now());
}
