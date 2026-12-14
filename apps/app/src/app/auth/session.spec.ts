import { TestBed } from '@angular/core/testing';
import { AuthApi } from '@whereisit/api-client';
import type { AuthSessionDto } from '@whereisit/shared-models';
import { of, Subject, throwError } from 'rxjs';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import {
  apiError,
  asha,
  authSession,
  fakeAccessToken,
  MemoryStorage,
  MemoryTokenStore,
} from '../testing/fixtures';
import { REFRESH_TOKEN_STORE } from './refresh-token-store';
import { Session, SIGNED_IN_HINT_KEY } from './session';

interface Options {
  /** Android or iOS: a secure token store, holding this token. */
  native?: string | null;
  /** Web: the "signed in" hint is set. */
  hint?: boolean;
}

function setUp({ native, hint = false }: Options = {}) {
  const storage = new MemoryStorage(hint ? { [SIGNED_IN_HINT_KEY]: '1' } : {});
  const tokens = native === undefined ? null : new MemoryTokenStore(native);
  const authApi = {
    refresh: vi.fn(() => of(authSession({ refreshToken: 'rotated-token' }))),
    signOut: vi.fn(() => of(undefined)),
    signOutEverywhere: vi.fn(() => of(undefined)),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthApi, useValue: authApi },
      { provide: REFRESH_TOKEN_STORE, useValue: tokens },
      { provide: KEY_VALUE_STORAGE, useValue: storage },
    ],
  });
  return { session: TestBed.inject(Session), authApi, tokens, storage };
}

const sessionOver = (code: string) => throwError(() => apiError('unauthorized', 401, { code }));

describe('Session', () => {
  describe('on the web', () => {
    it('skips the refresh call for someone who never signed in', async () => {
      const { session, authApi } = setUp();
      expect(session.status()).toBe('restoring');
      await session.restore();
      expect(session.status()).toBe('signed-out');
      expect(authApi.refresh).not.toHaveBeenCalled();
      expect(session.tokenTransport).toBe('cookie');
    });

    it('makes calls at start wait for the session to come back, so they carry its token', async () => {
      const { session, authApi } = setUp({ hint: true });
      const answer = new Subject<AuthSessionDto>();
      authApi.refresh.mockReturnValue(answer);
      void session.restore();
      const token = session.accessToken();
      await Promise.resolve();
      const fresh = authSession();
      answer.next(fresh);
      answer.complete();
      await expect(token).resolves.toBe(fresh.accessToken);
    });

    it('restores the session from the cookie', async () => {
      const { session, authApi } = setUp({ hint: true });
      await session.restore();
      expect(authApi.refresh).toHaveBeenCalledWith(undefined);
      expect(session.status()).toBe('signed-in');
      expect(session.user()).toEqual(asha);
      await expect(session.accessToken()).resolves.toMatch(/\./);
    });

    it('sets the hint at sign-in and removes it at sign-out', async () => {
      const { session, storage, authApi } = setUp();
      await session.establish(authSession());
      expect(storage.values.get(SIGNED_IN_HINT_KEY)).toBe('1');
      await session.signOut();
      expect(storage.values.has(SIGNED_IN_HINT_KEY)).toBe(false);
      expect(authApi.signOut).toHaveBeenCalledWith(undefined);
      expect(session.status()).toBe('signed-out');
    });

    it('retries once when another tab refreshed first', async () => {
      const { session, authApi } = setUp({ hint: true });
      authApi.refresh
        .mockReturnValueOnce(sessionOver('refresh_token_superseded'))
        .mockReturnValueOnce(of(authSession()));
      await session.restore();
      expect(authApi.refresh).toHaveBeenCalledTimes(2);
      expect(session.status()).toBe('signed-in');
    });
  });

  describe('on Android and iOS', () => {
    it('restores from the stored token and stores the new one', async () => {
      const { session, authApi, tokens } = setUp({ native: 'stored-token' });
      expect(session.tokenTransport).toBe('body');
      await session.restore();
      expect(authApi.refresh).toHaveBeenCalledWith('stored-token');
      expect(tokens?.token).toBe('rotated-token');
      expect(session.status()).toBe('signed-in');
    });

    it('signs out without a stored token', async () => {
      const { session, authApi } = setUp({ native: null });
      await session.restore();
      expect(session.status()).toBe('signed-out');
      expect(authApi.refresh).not.toHaveBeenCalled();
    });

    it('needs the refresh token in a sign-in answer', async () => {
      const { session } = setUp({ native: null });
      await expect(session.establish(authSession())).rejects.toThrow('tokenTransport "body"');
    });

    it('forgets the session on this device even when signing out offline', async () => {
      const { session, authApi, tokens } = setUp({ native: 'stored-token' });
      await session.restore();
      authApi.signOut.mockReturnValue(throwError(() => apiError('network', 0)));
      await session.signOut();
      expect(authApi.signOut).toHaveBeenCalledWith('rotated-token');
      expect(tokens?.token).toBeNull();
      expect(session.status()).toBe('signed-out');
    });
  });

  it('runs one refresh at a time', async () => {
    const { session, authApi } = setUp({ native: 'stored-token' });
    const answer = new Subject<AuthSessionDto>();
    authApi.refresh.mockReturnValue(answer);
    const first = session.refresh();
    const second = session.refresh();
    await Promise.resolve();
    answer.next(authSession({ refreshToken: 'next' }));
    answer.complete();
    expect(await first).toBe(await second);
    expect(authApi.refresh).toHaveBeenCalledTimes(1);
  });

  it.each(['refresh_token_invalid', 'refresh_token_superseded', 'account_suspended'])(
    'ends the session when the refresh answers %s',
    async (code) => {
      const { session, authApi, tokens } = setUp({ native: 'stored-token' });
      authApi.refresh.mockReturnValue(sessionOver(code));
      await session.restore();
      expect(session.status()).toBe('signed-out');
      expect(tokens?.token).toBeNull();
    },
  );

  it('keeps a saved session when offline at start, and restores it later', async () => {
    const { session, authApi, tokens } = setUp({ native: 'stored-token' });
    authApi.refresh.mockReturnValueOnce(throwError(() => apiError('network', 0)));
    await session.restore();
    expect(session.status()).toBe('signed-out');
    expect(session.restoreFailed()).toBe(true);
    expect(tokens?.token).toBe('stored-token');

    await session.restore();
    expect(session.status()).toBe('signed-in');
    expect(session.restoreFailed()).toBe(false);
  });

  it('refreshes the access token in its last minute', async () => {
    const { session, authApi } = setUp({ native: null });
    await session.establish(
      authSession({ accessToken: fakeAccessToken(50), refreshToken: 'first' }),
    );
    const fresh = authSession({ refreshToken: 'second' });
    authApi.refresh.mockReturnValue(of(fresh));
    await expect(session.accessToken()).resolves.toBe(fresh.accessToken);
    expect(authApi.refresh).toHaveBeenCalledWith('first');
  });

  it('uses the token lifetime, not the server clock', async () => {
    const { session, authApi } = setUp({ native: null });
    const token = fakeAccessToken(900);
    // The phone's clock is 20 minutes behind the server's: by the expiry time alone, it looks expired.
    await session.establish(
      authSession({
        accessToken: token,
        accessTokenExpiresAt: new Date(Date.now() - 1000).toISOString(),
        refreshToken: 'stored',
      }),
    );
    await expect(session.accessToken()).resolves.toBe(token);
    expect(authApi.refresh).not.toHaveBeenCalled();
  });

  it('hands out the newer token after a rejection, and refreshes when there is none', async () => {
    const { session, authApi } = setUp({ hint: true });
    await session.restore();
    const current = await session.accessToken();
    await expect(session.tokenAfterRejection('older-token')).resolves.toBe(current);
    expect(authApi.refresh).toHaveBeenCalledTimes(1);

    const fresh = authSession();
    authApi.refresh.mockReturnValue(of(fresh));
    await expect(session.tokenAfterRejection(current)).resolves.toBe(fresh.accessToken);
  });

  it('signs out everywhere only when the API confirms it', async () => {
    const { session, authApi } = setUp({ hint: true });
    await session.restore();
    authApi.signOutEverywhere.mockReturnValueOnce(throwError(() => apiError('network', 0)));
    await expect(session.signOutEverywhere()).rejects.toMatchObject({ kind: 'network' });
    expect(session.status()).toBe('signed-in');
    await session.signOutEverywhere();
    expect(session.status()).toBe('signed-out');
  });
});
