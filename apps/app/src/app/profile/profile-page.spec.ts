import { ApplicationRef } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular/alert-controller';
import { NavController } from '@ionic/angular/nav-controller';
import { provideIonicAngular } from '@ionic/angular/provide';
import { ToastController } from '@ionic/angular/toast-controller';
import { AuthApi } from '@whereisit/api-client';
import type { MeDto } from '@whereisit/shared-models';
import { of, throwError } from 'rxjs';
import { AREA_STORAGE_KEY } from '../area/area-store';
import { KEY_VALUE_STORAGE } from '../area/key-value-storage';
import { AuthGate } from '../auth/auth-gate';
import { REFRESH_TOKEN_STORE } from '../auth/refresh-token-store';
import { Session } from '../auth/session';
import { registerIcons } from '../icons';
import { apiError, asha, authSession, banerArea, MemoryStorage } from '../testing/fixtures';
import { ProfilePage } from './profile-page';

async function render(user: MeDto | null) {
  registerIcons();
  const authApi = {
    refresh: vi.fn(),
    signOut: vi.fn(() => of(undefined)),
    signOutEverywhere: vi.fn(() => of(undefined)),
  };
  const gate = { requireSignIn: vi.fn(async () => true), requireVerifiedPhone: vi.fn(async () => true) };
  const nav = { navigateForward: vi.fn(async () => true) };
  const alert = { present: vi.fn(async () => undefined), onDidDismiss: vi.fn(async () => ({ role: 'cancel' })) };
  const alerts = { create: vi.fn(async () => alert) };
  const toasts = { create: vi.fn(async () => ({ present: vi.fn(async () => undefined) })) };
  TestBed.configureTestingModule({
    imports: [ProfilePage],
    providers: [
      provideIonicAngular(),
      provideRouter([]),
      { provide: AuthApi, useValue: authApi },
      { provide: AuthGate, useValue: gate },
      { provide: NavController, useValue: nav },
      { provide: AlertController, useValue: alerts },
      { provide: ToastController, useValue: toasts },
      { provide: REFRESH_TOKEN_STORE, useValue: null },
      {
        provide: KEY_VALUE_STORAGE,
        useValue: new MemoryStorage({ [AREA_STORAGE_KEY]: JSON.stringify(banerArea) }),
      },
    ],
  });
  const session = TestBed.inject(Session);
  if (user) await session.establish(authSession({ user }));
  else await session.restore();
  const fixture = TestBed.createComponent(ProfilePage);
  await stable(fixture);
  const element = fixture.nativeElement as HTMLElement;
  return { fixture, element, session, authApi, gate, nav, alert, alerts, toasts };
}

async function stable(fixture: ComponentFixture<unknown>) {
  await TestBed.inject(ApplicationRef).whenStable();
  await fixture.whenStable();
}

function item(element: HTMLElement, text: string): HTMLElement {
  const found = Array.from(element.querySelectorAll<HTMLElement>('ion-item')).find((i) =>
    i.textContent?.includes(text),
  );
  if (!found) throw new Error(`No item "${text}"`);
  return found;
}

function toastMessages(toasts: { create: ReturnType<typeof vi.fn> }) {
  return toasts.create.mock.calls.map(([options]) => (options as { message: string }).message);
}

describe('ProfilePage', () => {
  it('invites a signed-out person to sign in, and still shows the area and the rules', async () => {
    const { element, gate } = await render(null);
    expect(element.querySelector('.signed-out h2')?.textContent).toContain('Ask and help as yourself');
    expect(item(element, 'Your area').textContent).toContain('Baner, Pune');
    expect(item(element, 'Community guidelines')).toBeTruthy();
    expect(item(element, 'Terms of use')).toBeTruthy();
    expect(element.textContent).not.toContain('Sign out');

    element.querySelector<HTMLElement>('.signed-out ion-button')?.click();
    expect(gate.requireSignIn).toHaveBeenCalledWith('general');
  });

  it('shows the person, how long they have lived here, and where', async () => {
    const { element } = await render(asha);
    expect(element.querySelector('wi-avatar')?.textContent?.trim()).toBe('A');
    expect(element.querySelector('.who h2')?.textContent).toContain('Asha Rao');
    expect(element.querySelector('.who')?.textContent).toContain('In Pune since June 2024');
    expect(element.querySelector('.who')?.textContent).toContain('Lives in Baner, Pune');
  });

  it('says born and raised, and asks for a name when there is none', async () => {
    const { element } = await render({ ...asha, displayName: null, bornHere: true, inCitySince: null });
    expect(element.querySelector('.who h2')?.textContent).toContain('Add your name');
    expect(element.querySelector('.who')?.textContent).toContain('Born and raised in Pune');
    expect(element.querySelector('wi-avatar ion-icon')).not.toBeNull();
  });

  it('opens Edit profile', async () => {
    const { element, nav } = await render(asha);
    item(element, 'Edit profile').click();
    expect(nav.navigateForward).toHaveBeenCalledWith('/profile/edit');
  });

  it('offers the phone check until the phone is verified', async () => {
    const { element, gate } = await render(asha);
    const phone = item(element, 'Verify phone');
    expect(phone.textContent).toContain('Needed to suggest, vote and confirm.');
    phone.click();
    expect(gate.requireVerifiedPhone).toHaveBeenCalledWith('general');
  });

  it('shows a verified phone masked, and no button', async () => {
    const { element } = await render({
      ...asha,
      phone: { masked: '+91 ••••• •3210', verifiedAt: '2026-12-13T10:00:00.000Z' },
    });
    const phone = element.querySelector('ion-item.phone');
    expect(phone?.textContent).toContain('Verified: +91 ••••• •3210');
    expect(phone?.hasAttribute('button')).toBe(false);
    expect(element.textContent).not.toContain('Verify phone');
  });

  it('signs out', async () => {
    const { fixture, element, session, authApi, toasts } = await render(asha);
    item(element, 'Sign out').click();
    await vi.waitFor(() => expect(toastMessages(toasts)).toEqual(['You are signed out.']));
    expect(authApi.signOut).toHaveBeenCalled();
    expect(session.signedIn()).toBe(false);
    await stable(fixture);
    expect(element.querySelector('.signed-out')).not.toBeNull();
  });

  it('asks before signing out on all devices, and does nothing if cancelled', async () => {
    const { element, authApi, alert, alerts, session } = await render(asha);
    item(element, 'Sign out on all devices').click();
    await vi.waitFor(() => expect(alert.onDidDismiss).toHaveBeenCalled());
    expect(alerts.create).toHaveBeenCalledWith(
      expect.objectContaining({ header: 'Sign out on all devices?' }),
    );
    expect(authApi.signOutEverywhere).not.toHaveBeenCalled();
    expect(session.signedIn()).toBe(true);
  });

  it('signs out on all devices once confirmed', async () => {
    const { element, authApi, alert, toasts, session } = await render(asha);
    alert.onDidDismiss.mockResolvedValue({ role: 'destructive' });
    item(element, 'Sign out on all devices').click();
    await vi.waitFor(() => expect(toastMessages(toasts)).toEqual(['You are signed out.']));
    expect(authApi.signOutEverywhere).toHaveBeenCalled();
    expect(session.signedIn()).toBe(false);
  });

  it('keeps the session when signing out everywhere fails offline', async () => {
    const { element, authApi, alert, toasts, session } = await render(asha);
    alert.onDidDismiss.mockResolvedValue({ role: 'destructive' });
    authApi.signOutEverywhere.mockReturnValue(throwError(() => apiError('network', 0)));
    item(element, 'Sign out on all devices').click();
    await vi.waitFor(() => expect(toasts.create).toHaveBeenCalled());
    expect(toastMessages(toasts)[0]).not.toBe('You are signed out.');
    expect(session.signedIn()).toBe(true);
  });
});
