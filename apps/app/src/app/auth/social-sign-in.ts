import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { appSettings } from '../app-settings';

export interface AppleSignInResult {
  idToken: string;
  /** The raw nonce; Apple received its SHA-256 and put that in the token. */
  nonce: string;
  /** Apple sends the name only at the first sign-in, outside the token. */
  displayName?: string;
}

type Platform = 'web' | 'android' | 'ios';

/** The shape of `appSettings.auth`. */
export interface SignInSettings {
  google: { webClientId: string; iosClientId: string };
  apple: { ios: boolean; webServicesId: string; webRedirectUrl: string };
}

/**
 * Which sign-in buttons appear where (AUTH-02, docs/design/UX.md §3): Google
 * wherever its client ID is set; Apple on iOS and the web, never on Android.
 * On iOS, Google appears only alongside Apple (App Store rule 4.8).
 */
export function availableProviders(platform: Platform, settings: SignInSettings) {
  const apple =
    platform === 'ios'
      ? settings.apple.ios
      : platform === 'web' && !!settings.apple.webServicesId && !!settings.apple.webRedirectUrl;
  const google =
    platform === 'ios' ? !!settings.google.iosClientId && apple : !!settings.google.webClientId;
  return { google, apple };
}

/** Thrown when the person closed the Google or Apple sheet: not an error to show. */
export class SignInCancelled extends Error {
  override readonly name = 'SignInCancelled';
}

/**
 * Google and Apple sign-in through `@capgo/capacitor-social-login`: native
 * sheets on Android and iOS, Google's and Apple's own scripts on the web. The
 * plugin is loaded only when a button is used. Returns ID tokens for the API
 * to check; nothing else from the provider is trusted.
 */
@Injectable({ providedIn: 'root' })
export class SocialSignIn {
  private readonly platform = Capacitor.getPlatform() as Platform;
  readonly available = availableProviders(this.platform, appSettings.auth);
  private plugin: Promise<typeof import('@capgo/capacitor-social-login').SocialLogin> | null = null;

  /** A Google ID token. Throws `SignInCancelled` if the person backed out. */
  async google(): Promise<string> {
    const plugin = await this.load();
    const { result } = await this.run(() =>
      plugin.login({ provider: 'google', options: { scopes: ['profile', 'email'] } }),
    );
    const idToken = 'idToken' in result ? result.idToken : null;
    if (!idToken) throw new Error('Google returned no ID token');
    return idToken;
  }

  /** An Apple ID token with its nonce. Throws `SignInCancelled` if the person backed out. */
  async apple(): Promise<AppleSignInResult> {
    const plugin = await this.load();
    const nonce = randomNonce();
    const hashedNonce = await sha256Hex(nonce);
    const { result } = await this.run(() =>
      plugin.login({ provider: 'apple', options: { scopes: ['name', 'email'], nonce: hashedNonce } }),
    );
    if (!('profile' in result) || !result.idToken) throw new Error('Apple returned no ID token');
    const profile = result.profile as { givenName?: string | null; familyName?: string | null };
    const displayName = [profile.givenName, profile.familyName].filter(Boolean).join(' ').trim();
    return { idToken: result.idToken, nonce, ...(displayName ? { displayName } : {}) };
  }

  private load() {
    this.plugin ??= import('@capgo/capacitor-social-login').then(async ({ SocialLogin }) => {
      const { google, apple } = appSettings.auth;
      await SocialLogin.initialize({
        ...(this.available.google
          ? {
              google: {
                webClientId: google.webClientId || undefined,
                iOSClientId: google.iosClientId || undefined,
                mode: 'online' as const,
              },
            }
          : {}),
        ...(this.available.apple
          ? {
              apple:
                this.platform === 'ios'
                  ? { redirectUrl: '' }
                  : { clientId: apple.webServicesId, redirectUrl: apple.webRedirectUrl },
            }
          : {}),
      });
      return SocialLogin;
    });
    return this.plugin;
  }

  private async run<T>(login: () => Promise<T>): Promise<T> {
    try {
      return await login();
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'USER_CANCELLED') {
        throw new SignInCancelled();
      }
      throw error;
    }
  }
}

function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
