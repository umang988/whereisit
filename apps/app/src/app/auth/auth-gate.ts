import { inject, Injectable, type Type } from '@angular/core';
import { ModalController } from '@ionic/angular/modal-controller';
import { Session } from './session';
import type { SignInReason } from './sign-in-modal';

/**
 * Deferred sign-in (docs/design/UX.md §2): people browse freely and are asked
 * to sign in, and later to verify a phone, only when an action needs it. The
 * screen calls the gate and then carries on with what the person started:
 *
 *     if (await gate.requireVerifiedPhone('suggest')) await this.postSuggestion();
 *
 * The screen stays open underneath, so nothing typed is lost.
 */
@Injectable({ providedIn: 'root' })
export class AuthGate {
  private readonly session = inject(Session);
  private readonly modals = inject(ModalController);

  /** True once signed in, asking first if needed. False if the person closed sign-in. */
  async requireSignIn(reason: SignInReason = 'general'): Promise<boolean> {
    await this.session.restore();
    if (this.session.signedIn()) return true;
    const { SignInModal } = await import('./sign-in-modal');
    await this.present(SignInModal, { reason });
    return this.session.signedIn();
  }

  /**
   * True once signed in with a verified phone (AUTH-08), asking for whichever
   * is missing. Adding a place, suggesting, voting and confirming need it;
   * posting a request doesn't.
   */
  async requireVerifiedPhone(reason: SignInReason = 'general'): Promise<boolean> {
    if (!(await this.requireSignIn(reason))) return false;
    if (this.session.user()?.phone) return true;
    const { PhoneCheckModal } = await import('./phone-check-modal');
    await this.present(PhoneCheckModal, {});
    return !!this.session.user()?.phone;
  }

  /**
   * True once signed in with a name, asking for whichever is missing. Posting
   * a request needs it: others see the name with the request.
   */
  async requireName(reason: SignInReason = 'general'): Promise<boolean> {
    if (!(await this.requireSignIn(reason))) return false;
    if (this.session.user()?.displayName) return true;
    const { NameStepModal } = await import('./name-step-modal');
    await this.present(NameStepModal, {});
    return !!this.session.user()?.displayName;
  }

  private async present(component: Type<unknown>, componentProps: Record<string, unknown>) {
    const modal = await this.modals.create({ component, componentProps });
    await modal.present();
    await modal.onDidDismiss();
  }
}
