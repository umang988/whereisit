import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/modal-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { AuthApi, UsersApi } from '@whereisit/api-client';
import type { MeDto } from '@whereisit/shared-models';
import { of, throwError } from 'rxjs';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { registerIcons } from '../icons';
import { apiError, asha, authSession, MemoryStorage } from '../testing/fixtures';
import { indianMobileDigits, PhoneCheckModal } from './phone-check-modal';
import { REFRESH_TOKEN_STORE } from './refresh-token-store';
import { Session } from './session';

const verified: MeDto = {
  ...asha,
  phone: { masked: '+91 ••••• •3210', verifiedAt: '2026-12-13T10:00:00.000Z' },
};

describe('indianMobileDigits', () => {
  it.each([
    ['98765 43210', '9876543210'],
    ['+91 98765-43210', '9876543210'],
    ['(+91) 98765 43210', '9876543210'],
    ['09876543210', '9876543210'],
    ['919876543210', '9876543210'],
    ['0091 98765 43210', '9876543210'],
    ['9198765432', '9198765432'],
  ])('reads %s', (raw, digits) => {
    expect(indianMobileDigits(raw)).toBe(digits);
  });

  it.each(['', '12345 67890', '98765 4321', '98765 432100', '+1 415 555 0100'])(
    'refuses "%s"',
    (raw) => {
      expect(indianMobileDigits(raw)).toBeNull();
    },
  );
});

async function render() {
  registerIcons();
  const modals = { dismiss: vi.fn(async () => true) };
  const usersApi = {
    me: vi.fn(() => of(verified)),
    updateProfile: vi.fn(),
    startPhoneCheck: vi.fn(() => of({ expiresInSeconds: 600, resendAfterSeconds: 45 })),
    verifyPhone: vi.fn(() => of(verified)),
  };
  TestBed.configureTestingModule({
    imports: [PhoneCheckModal],
    providers: [
      provideIonicAngular(),
      { provide: ModalController, useValue: modals },
      { provide: UsersApi, useValue: usersApi },
      { provide: AuthApi, useValue: {} },
      { provide: REFRESH_TOKEN_STORE, useValue: null },
      { provide: KEY_VALUE_STORAGE, useValue: new MemoryStorage() },
    ],
  });
  const session = TestBed.inject(Session);
  await session.establish(authSession());
  const fixture = TestBed.createComponent(PhoneCheckModal);
  await stable(fixture);
  const element = fixture.nativeElement as HTMLElement;
  return { fixture, element, modals, usersApi, session };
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

function submitNumber(element: HTMLElement, number: string) {
  input(element, 'form ion-input', number);
  element.querySelector('form')?.dispatchEvent(new Event('submit'));
}

async function until(fixture: ComponentFixture<unknown>, check: () => void) {
  await vi.waitFor(async () => {
    await stable(fixture);
    check();
  });
}

describe('PhoneCheckModal', () => {
  it('says why, and that the number stays private', async () => {
    const { element } = await render();
    expect(element.querySelector('ion-title')?.textContent).toContain('Verify your phone once');
    expect(element.textContent).toContain('Your number is never shown to anyone.');
    const field = element.querySelector('form ion-input');
    expect(field?.getAttribute('type')).toBe('tel');
    expect(field?.getAttribute('autocomplete')).toBe('tel-national');
    expect(element.querySelector('.prefix')?.textContent).toContain('+91');
  });

  it('sends a WhatsApp code to the number as typed, then verifies it', async () => {
    const { fixture, element, usersApi, modals, session } = await render();
    submitNumber(element, '+91 98765-43210');
    await until(fixture, () => expect(element.querySelector('wi-code-entry')).not.toBeNull());
    expect(usersApi.startPhoneCheck).toHaveBeenCalledWith({ phone: '+919876543210' });
    expect(element.textContent).toContain('We sent a code on WhatsApp to +91 98765 43210.');

    input(element, 'wi-code-entry ion-input', '123456');
    await vi.waitFor(() => expect(modals.dismiss).toHaveBeenCalledWith(verified, 'verified'));
    expect(usersApi.verifyPhone).toHaveBeenCalledWith({ phone: '+919876543210', code: '123456' });
    expect(session.user()?.phone?.masked).toBe('+91 ••••• •3210');
  });

  it('checks the number before sending', async () => {
    const { fixture, element, usersApi } = await render();
    submitNumber(element, '12345 67890');
    await stable(fixture);
    expect(element.querySelector('.field-error')?.textContent).toContain(
      'Enter a 10-digit Indian mobile number.',
    );
    expect(usersApi.startPhoneCheck).not.toHaveBeenCalled();
  });

  it('says when WhatsApp could not send the code', async () => {
    const { fixture, element, usersApi } = await render();
    usersApi.startPhoneCheck.mockReturnValue(
      throwError(() => apiError('server', 503, { code: 'whatsapp_not_sent' })),
    );
    submitNumber(element, '98765 43210');
    await until(fixture, () =>
      expect(element.querySelector('.field-error')?.textContent).toContain(
        "We couldn't send the WhatsApp message. Try again in a minute.",
      ),
    );
    expect(element.querySelector('wi-code-entry')).toBeNull();
  });

  it('says how many tries are left after a wrong code', async () => {
    const { fixture, element, usersApi, modals } = await render();
    usersApi.verifyPhone.mockReturnValue(
      throwError(() => apiError('invalid', 400, { code: 'code_wrong', attemptsLeft: 2 })),
    );
    submitNumber(element, '98765 43210');
    await until(fixture, () => expect(element.querySelector('wi-code-entry')).not.toBeNull());
    input(element, 'wi-code-entry ion-input', '000000');
    await until(fixture, () =>
      expect(element.querySelector('wi-code-entry [role="alert"]')?.textContent).toContain(
        "That code isn't right. 2 tries left.",
      ),
    );
    expect(modals.dismiss).not.toHaveBeenCalled();
  });

  it('explains a number verified on another account, with a way to reach support', async () => {
    const { fixture, element, usersApi, modals } = await render();
    usersApi.verifyPhone.mockReturnValue(
      throwError(() => apiError('other', 409, { code: 'phone_taken' })),
    );
    submitNumber(element, '98765 43210');
    await until(fixture, () => expect(element.querySelector('wi-code-entry')).not.toBeNull());
    input(element, 'wi-code-entry ion-input', '123456');
    await until(fixture, () =>
      expect(element.querySelector('.field-error')?.textContent).toContain(
        'This number is already verified on another account.',
      ),
    );
    const support = element.querySelector<HTMLElement & { href?: string }>('.support');
    expect(support?.textContent).toContain('Contact support');
    expect(support?.href).toMatch(/^mailto:/);
    expect(modals.dismiss).not.toHaveBeenCalled();
  });

  it('carries on when the phone was verified on another device meanwhile', async () => {
    const { element, usersApi, modals } = await render();
    usersApi.startPhoneCheck.mockReturnValue(
      throwError(() => apiError('other', 409, { code: 'phone_already_verified' })),
    );
    submitNumber(element, '98765 43210');
    await vi.waitFor(() => expect(modals.dismiss).toHaveBeenCalledWith(verified, 'verified'));
    expect(usersApi.me).toHaveBeenCalled();
  });

  it('closes as cancelled while the phone is still unverified', async () => {
    const { element, modals } = await render();
    const close = Array.from(element.querySelectorAll<HTMLElement>('ion-header ion-button')).find(
      (b) => b.textContent?.includes('Close'),
    );
    close?.click();
    expect(modals.dismiss).toHaveBeenCalledWith(null, 'cancel');
  });
});
