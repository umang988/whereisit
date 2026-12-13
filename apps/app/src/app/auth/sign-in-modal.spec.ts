import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/modal-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { AuthApi, UsersApi } from '@whereisit/api-client';
import { of, throwError } from 'rxjs';
import { AREA_STORAGE_KEY } from '../area/area-store';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { TERMS_VERSION } from '../i18n/messages';
import { registerIcons } from '../icons';
import { apiError, asha, authSession, banerArea, MemoryStorage } from '../testing/fixtures';
import { REFRESH_TOKEN_STORE } from './refresh-token-store';
import { Session } from './session';
import { SignInModal } from './sign-in-modal';
import { SignInCancelled, SocialSignIn } from './social-sign-in';

async function render(reason: 'post' | 'general' = 'post') {
  registerIcons();
  const modals = { dismiss: vi.fn(async () => true), create: vi.fn() };
  const authApi = {
    startEmailSignIn: vi.fn(() => of({ expiresInSeconds: 600, resendAfterSeconds: 30 })),
    verifyEmailCode: vi.fn(() => of(authSession())),
    signInWithGoogle: vi.fn(() => of(authSession())),
    signInWithApple: vi.fn(),
    refresh: vi.fn(),
    signOut: vi.fn(),
  };
  const social = {
    available: { google: true, apple: false },
    google: vi.fn(async () => 'google-id-token'),
    apple: vi.fn(),
  };
  TestBed.configureTestingModule({
    imports: [SignInModal],
    providers: [
      provideIonicAngular(),
      { provide: ModalController, useValue: modals },
      { provide: AuthApi, useValue: authApi },
      { provide: UsersApi, useValue: { updateProfile: vi.fn() } },
      { provide: SocialSignIn, useValue: social },
      { provide: REFRESH_TOKEN_STORE, useValue: null },
      {
        provide: KEY_VALUE_STORAGE,
        useValue: new MemoryStorage({ [AREA_STORAGE_KEY]: JSON.stringify(banerArea) }),
      },
    ],
  });
  const fixture = TestBed.createComponent(SignInModal);
  fixture.componentRef.setInput('reason', reason);
  await stable(fixture);
  const element = fixture.nativeElement as HTMLElement;
  return { fixture, element, modals, authApi, social, session: TestBed.inject(Session) };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
}

function input(element: HTMLElement, selector: string, value: string) {
  element
    .querySelector(selector)
    ?.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
}

function button(element: HTMLElement, text: string): HTMLElement {
  const found = Array.from(element.querySelectorAll<HTMLElement>('ion-button')).find((b) =>
    b.textContent?.includes(text),
  );
  if (!found) throw new Error(`No button "${text}"`);
  return found;
}

async function sendCode(fixture: ComponentFixture<unknown>, element: HTMLElement, email: string) {
  input(element, 'form.email ion-input', email);
  element.querySelector('form.email')?.dispatchEvent(new Event('submit'));
  await vi.waitFor(async () => {
    await stable(fixture);
    expect(element.querySelector('wi-code-entry')).not.toBeNull();
  });
}

describe('SignInModal', () => {
  it('names the action, and offers Google, an email code and the terms', async () => {
    const { element } = await render('post');
    expect(element.querySelector('ion-title')?.textContent).toContain('Sign in to post your request');
    expect(button(element, 'Continue with Google')).toBeTruthy();
    expect(element.textContent).not.toContain('Continue with Apple');
    expect(element.querySelector('form.email ion-input')?.getAttribute('autocomplete')).toBe('email');
    const links = Array.from(element.querySelectorAll('.terms a')).map((a) => a.textContent?.trim());
    expect(links).toEqual(['terms', 'community guidelines']);
  });

  it('checks the address before asking for a code', async () => {
    const { fixture, element, authApi } = await render();
    input(element, 'form.email ion-input', 'asha');
    element.querySelector('form.email')?.dispatchEvent(new Event('submit'));
    await stable(fixture);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Enter an email address, like name@example.com.',
    );
    expect(authApi.startEmailSignIn).not.toHaveBeenCalled();
  });

  it('signs a returning person in with an email code and carries on', async () => {
    const { fixture, element, authApi, modals, session } = await render();
    await sendCode(fixture, element, ' asha@example.com ');
    expect(authApi.startEmailSignIn).toHaveBeenCalledWith({ email: 'asha@example.com' });
    expect(element.textContent).toContain('Enter the code we sent to asha@example.com.');

    input(element, 'wi-code-entry ion-input', '123 456');
    await vi.waitFor(() => expect(modals.dismiss).toHaveBeenCalledWith(asha, 'signed-in'));
    expect(authApi.verifyEmailCode).toHaveBeenCalledWith({
      email: 'asha@example.com',
      code: '123456',
      termsVersion: TERMS_VERSION,
      tokenTransport: 'cookie',
    });
    expect(session.signedIn()).toBe(true);
  });

  it('says how many tries are left after a wrong code', async () => {
    const { fixture, element, authApi } = await render();
    authApi.verifyEmailCode.mockReturnValue(
      throwError(() => apiError('invalid', 400, { code: 'code_wrong', attemptsLeft: 4 })),
    );
    await sendCode(fixture, element, 'asha@example.com');
    input(element, 'wi-code-entry ion-input', '000000');
    await vi.waitFor(async () => {
      await stable(fixture);
      expect(element.querySelector('wi-code-entry [role="alert"]')?.textContent).toContain(
        "That code isn't right. 4 tries left.",
      );
    });
  });

  it('says when the code could not be sent', async () => {
    const { fixture, element, authApi } = await render();
    authApi.startEmailSignIn.mockReturnValue(
      throwError(() => apiError('server', 503, { code: 'email_not_sent' })),
    );
    input(element, 'form.email ion-input', 'asha@example.com');
    element.querySelector('form.email')?.dispatchEvent(new Event('submit'));
    await vi.waitFor(async () => {
      await stable(fixture);
      expect(element.querySelector('[role="alert"]')?.textContent).toContain(
        "We couldn't send the code. Check the address and try again.",
      );
    });
  });

  it('asks a new person for their name before carrying on', async () => {
    const { fixture, element, authApi, modals } = await render();
    authApi.verifyEmailCode.mockReturnValue(
      of(authSession({ isNewUser: true, user: { ...asha, displayName: null, homeArea: null } })),
    );
    await sendCode(fixture, element, 'asha@example.com');
    input(element, 'wi-code-entry ion-input', '123456');
    await vi.waitFor(async () => {
      await stable(fixture);
      expect(element.querySelector('wi-profile-form')).not.toBeNull();
    });
    expect(element.querySelector('ion-title')?.textContent).toContain('Welcome to WhereIsIt');
    // The browsing area is offered as the home area.
    expect(element.textContent).toContain('Baner, Pune');
    expect(modals.dismiss).not.toHaveBeenCalled();
  });

  it('signs in with Google', async () => {
    const { element, authApi, modals } = await render();
    button(element, 'Continue with Google').click();
    await vi.waitFor(() => expect(modals.dismiss).toHaveBeenCalledWith(asha, 'signed-in'));
    expect(authApi.signInWithGoogle).toHaveBeenCalledWith({
      idToken: 'google-id-token',
      termsVersion: TERMS_VERSION,
      tokenTransport: 'cookie',
    });
  });

  it('stays quietly on the screen when Google sign-in is closed', async () => {
    const { fixture, element, social, authApi, modals } = await render();
    social.google.mockRejectedValue(new SignInCancelled());
    button(element, 'Continue with Google').click();
    await vi.waitFor(() => expect(social.google).toHaveBeenCalled());
    await stable(fixture);
    expect(element.querySelector('form.email [role="alert"]')?.textContent?.trim()).toBe('');
    expect(authApi.signInWithGoogle).not.toHaveBeenCalled();
    expect(modals.dismiss).not.toHaveBeenCalled();
  });

  it('suggests the email code when Google sign-in fails', async () => {
    const { fixture, element, authApi } = await render();
    authApi.signInWithGoogle.mockReturnValue(
      throwError(() => apiError('unauthorized', 401, { code: 'id_token_invalid' })),
    );
    button(element, 'Continue with Google').click();
    await vi.waitFor(async () => {
      await stable(fixture);
      expect(element.querySelector('[role="alert"]')?.textContent).toContain(
        "We couldn't sign you in with Google. Try again, or get a code by email.",
      );
    });
  });
});
