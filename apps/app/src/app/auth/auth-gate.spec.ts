import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModalController } from '@ionic/angular/modal-controller';
import type { MeDto } from '@whereisit/shared-models';
import { asha } from '../testing/fixtures';
import { AuthGate } from './auth-gate';
import { NameStepModal } from './name-step-modal';
import { PhoneCheckModal } from './phone-check-modal';
import { Session } from './session';
import { SignInModal } from './sign-in-modal';

const verified: MeDto = {
  ...asha,
  phone: { masked: '+91 ••••• •3210', verifiedAt: '2026-12-13T10:00:00.000Z' },
};

/**
 * A gate over a fake session. `onDismiss` stands in for what the person does
 * in the modal (signs in, verifies, or closes it).
 */
function setUp(user: MeDto | null, onDismiss: (component: unknown) => void = () => undefined) {
  const signedIn = signal(user !== null);
  const current = signal(user);
  const session = {
    restore: vi.fn(async () => undefined),
    signedIn,
    user: current,
    /** What the modals do to the session. */
    become(next: MeDto | null) {
      current.set(next);
      signedIn.set(next !== null);
    },
  };
  const modals = {
    create: vi.fn(async ({ component }: { component: unknown }) => ({
      present: vi.fn(async () => undefined),
      onDidDismiss: vi.fn(async () => {
        onDismiss(component);
        return { role: 'cancel' };
      }),
    })),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: Session, useValue: session },
      { provide: ModalController, useValue: modals },
    ],
  });
  return { gate: TestBed.inject(AuthGate), session, modals };
}

describe('AuthGate', () => {
  it('lets a signed-in person straight through, once the saved session is restored', async () => {
    const { gate, session, modals } = setUp(asha);
    await expect(gate.requireSignIn('post')).resolves.toBe(true);
    expect(session.restore).toHaveBeenCalled();
    expect(modals.create).not.toHaveBeenCalled();
  });

  it('asks for sign-in, naming the action, and carries on once signed in', async () => {
    const { gate, session, modals } = setUp(null, () => session.become(asha));
    await expect(gate.requireSignIn('post')).resolves.toBe(true);
    expect(modals.create).toHaveBeenCalledWith({
      component: SignInModal,
      componentProps: { reason: 'post' },
    });
  });

  it('stops when sign-in is closed', async () => {
    const { gate } = setUp(null);
    await expect(gate.requireSignIn('post')).resolves.toBe(false);
  });

  it('lets a verified person suggest without asking anything', async () => {
    const { gate, modals } = setUp(verified);
    await expect(gate.requireVerifiedPhone('suggest')).resolves.toBe(true);
    expect(modals.create).not.toHaveBeenCalled();
  });

  it('asks for the phone check when the phone is not verified yet', async () => {
    const { gate, session, modals } = setUp(asha, () => session.become(verified));
    await expect(gate.requireVerifiedPhone('suggest')).resolves.toBe(true);
    expect(modals.create).toHaveBeenCalledTimes(1);
    expect(modals.create).toHaveBeenCalledWith({ component: PhoneCheckModal, componentProps: {} });
  });

  it('asks for sign-in, then the phone check, in one go', async () => {
    const { gate, session, modals } = setUp(null, (component) =>
      session.become(component === SignInModal ? asha : verified),
    );
    await expect(gate.requireVerifiedPhone('vote')).resolves.toBe(true);
    expect(modals.create.mock.calls.map(([options]) => options.component)).toEqual([
      SignInModal,
      PhoneCheckModal,
    ]);
  });

  it('stops when the phone check is closed', async () => {
    const { gate } = setUp(asha);
    await expect(gate.requireVerifiedPhone('confirm')).resolves.toBe(false);
  });

  it('never asks for a phone when sign-in is closed', async () => {
    const { gate, modals } = setUp(null);
    await expect(gate.requireVerifiedPhone('suggest')).resolves.toBe(false);
    expect(modals.create).toHaveBeenCalledTimes(1);
  });

  it('lets a named person post without asking anything', async () => {
    const { gate, modals } = setUp(asha);
    await expect(gate.requireName('post')).resolves.toBe(true);
    expect(modals.create).not.toHaveBeenCalled();
  });

  it('asks for a name before the first post when there is none', async () => {
    const { gate, session, modals } = setUp({ ...asha, displayName: null }, () =>
      session.become(asha),
    );
    await expect(gate.requireName('post')).resolves.toBe(true);
    expect(modals.create).toHaveBeenCalledWith({ component: NameStepModal, componentProps: {} });
  });

  it('asks for sign-in, then a name, and stops if the name step is closed', async () => {
    const { gate, session, modals } = setUp(null, (component) => {
      if (component === SignInModal) session.become({ ...asha, displayName: null });
    });
    await expect(gate.requireName('post')).resolves.toBe(false);
    expect(modals.create.mock.calls.map(([options]) => options.component)).toEqual([
      SignInModal,
      NameStepModal,
    ]);
  });
});
